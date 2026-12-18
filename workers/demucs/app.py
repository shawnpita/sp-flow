from __future__ import annotations
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

DATA_DIR = Path(os.getenv("DATA_DIR", "/data")).resolve()
JOBS_DIR = DATA_DIR / "jobs"
TORCH_HOME = Path(os.getenv("TORCH_HOME", "/models")).resolve()
JOBS_DIR.mkdir(parents=True, exist_ok=True)
TORCH_HOME.mkdir(parents=True, exist_ok=True)
os.environ["TORCH_HOME"] = str(TORCH_HOME)

API_TOKEN = os.getenv("WORKER_API_TOKEN", "")
ALLOWED_SOURCE_HOSTS = {h.strip().lower() for h in os.getenv("ALLOWED_SOURCE_HOSTS", "").split(",") if h.strip()}
MAX_SOURCE_BYTES = int(os.getenv("MAX_SOURCE_BYTES", str(500 * 1024 * 1024)))
MAX_JOB_SECONDS = int(os.getenv("MAX_JOB_SECONDS", str(90 * 60)))
MAX_WORKERS = max(1, min(2, int(os.getenv("MAX_WORKERS", "1"))))
RETENTION_HOURS = max(24, int(os.getenv("JOB_RETENTION_HOURS", "168")))
MODELS = {
    "htdemucs": ["vocals", "drums", "bass", "other"],
    "htdemucs_ft": ["vocals", "drums", "bass", "other"],
    "htdemucs_6s": ["vocals", "drums", "bass", "other", "guitar", "piano"],
}
EXTENSIONS = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".webm"}

app = FastAPI(title="SP-Flow Self-Hosted Demucs Worker", version="1.0.0")
executor = ThreadPoolExecutor(max_workers=MAX_WORKERS, thread_name_prefix="demucs")
jobs: dict[str, dict[str, Any]] = {}
lock = threading.RLock()


class StartJob(BaseModel):
    source_url: str = Field(min_length=20, max_length=5000)
    source_name: str = Field(default="audio.wav", min_length=1, max_length=180)
    model: str = Field(default="htdemucs_6s", min_length=3, max_length=40)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def persist(job: dict[str, Any]) -> None:
    job["updated_at"] = now()
    folder = JOBS_DIR / job["id"]
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / "job.json"
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(job), encoding="utf-8")
    temporary.replace(target)


def public_job(job: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": job["id"], "status": job["status"], "model": job["model"],
        "progress": int(job.get("progress", 0)), "error": job.get("error"),
        "stems": sorted(job.get("stem_files", {}).keys()), "metrics": job.get("metrics"),
        "created_at": job.get("created_at"), "updated_at": job.get("updated_at"),
    }


def auth(authorization: str | None = Header(default=None)) -> None:
    if not API_TOKEN or API_TOKEN == "replace-with-a-long-random-secret":
        raise HTTPException(status_code=503, detail="Worker API token has not been configured.")
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(supplied, API_TOKEN):
        raise HTTPException(status_code=401, detail="Unauthorized worker request.")


def validate_source(source_url: str) -> None:
    parsed = urlparse(source_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host or parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="Source URL must be an HTTPS signed download URL.")
    if not ALLOWED_SOURCE_HOSTS or host not in ALLOWED_SOURCE_HOSTS:
        raise HTTPException(status_code=403, detail="Source host is not on the worker allowlist.")


def download_source(source_url: str, target: Path) -> None:
    size = 0
    try:
        with httpx.Client(timeout=httpx.Timeout(180.0, connect=20.0), follow_redirects=False) as client:
            with client.stream("GET", source_url) as response:
                response.raise_for_status()
                declared = int(response.headers.get("content-length") or 0)
                if declared and declared > MAX_SOURCE_BYTES:
                    raise RuntimeError("Source audio exceeds the worker's configured size limit.")
                with target.open("wb") as output:
                    for chunk in response.iter_bytes(1024 * 1024):
                        size += len(chunk)
                        if size > MAX_SOURCE_BYTES:
                            raise RuntimeError("Source audio exceeds the worker's configured size limit.")
                        output.write(chunk)
    except RuntimeError:
        raise
    except Exception as exc:
        # Never include a signed URL in error text or logs.
        raise RuntimeError("The worker could not download the private source audio from Supabase.") from exc
    if size < 128:
        raise RuntimeError("The source audio download was empty or incomplete.")


def choose_device() -> str:
    if os.getenv("DEMUCS_DEVICE", "auto").strip().lower() == "cpu":
        return "cpu"
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


def run_job(job_id: str, source_url: str, source_name: str, model: str) -> None:
    started = time.monotonic()
    folder = JOBS_DIR / job_id
    suffix = Path(source_name).suffix.lower()
    if suffix not in EXTENSIONS:
        suffix = ".wav"
    source = folder / ("source" + suffix)
    output = folder / "outputs"
    output.mkdir(parents=True, exist_ok=True)
    try:
        with lock:
            jobs[job_id]["status"] = "processing"
            jobs[job_id]["progress"] = 5
            persist(jobs[job_id])
        download_source(source_url, source)
        with lock:
            jobs[job_id]["progress"] = 15
            persist(jobs[job_id])

        device = choose_device()
        command = [
            sys.executable, "-m", "demucs.separate",
            "--name", model, "--device", device, "--shifts", "1",
            "--overlap", "0.25", "--clip-mode", "rescale",
            "--out", str(output), str(source),
        ]
        completed = subprocess.run(
            command, cwd=str(folder), capture_output=True, text=True,
            timeout=MAX_JOB_SECONDS, check=False,
        )
        if completed.returncode:
            details = (completed.stderr or completed.stdout or "Demucs exited without a diagnostic.").strip()
            details = re.sub(r"https?://\S+", "[source-url]", details)
            raise RuntimeError(details[-1200:])

        expected = MODELS[model]
        found: dict[str, str] = {}
        for candidate in output.rglob("*.wav"):
            stem = candidate.stem.lower()
            if stem in expected and candidate.is_file() and candidate.stat().st_size > 44:
                found[stem] = str(candidate.resolve())
        missing = [stem for stem in expected if stem not in found]
        if missing:
            raise RuntimeError("Demucs did not produce the expected stems: " + ", ".join(missing))
        source.unlink(missing_ok=True)

        with lock:
            job = jobs[job_id]
            job["status"] = "succeeded"
            job["progress"] = 100
            job["stem_files"] = found
            job["metrics"] = {
                "duration_ms": int((time.monotonic() - started) * 1000),
                "device": device, "model": model,
            }
            persist(job)
    except subprocess.TimeoutExpired:
        with lock:
            jobs[job_id]["status"] = "failed"
            jobs[job_id]["error"] = "Demucs exceeded the worker's maximum processing time."
            persist(jobs[job_id])
    except Exception as exc:
        with lock:
            jobs[job_id]["status"] = "failed"
            jobs[job_id]["error"] = str(exc)[:1200] or "Demucs separation failed."
            persist(jobs[job_id])


def load_jobs() -> None:
    cutoff = time.time() - RETENTION_HOURS * 3600
    for record in JOBS_DIR.glob("*/job.json"):
        try:
            job = json.loads(record.read_text(encoding="utf-8"))
            job_id = str(uuid.UUID(job["id"]))
            folder = JOBS_DIR / job_id
            if job.get("status") in {"succeeded", "failed"} and folder.stat().st_mtime < cutoff:
                import shutil
                shutil.rmtree(folder, ignore_errors=True)
                continue
            if job.get("status") in {"queued", "processing"}:
                job["status"] = "failed"
                job["error"] = "The worker restarted during this job. Start separation again."
                persist(job)
            jobs[job_id] = job
        except Exception:
            continue


load_jobs()


@app.get("/healthz")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "sp-flow-demucs-worker", "version": "1.0.0"}


@app.post("/v1/jobs", dependencies=[Depends(auth)])
def create_job(request: StartJob) -> dict[str, Any]:
    if request.model not in MODELS:
        raise HTTPException(status_code=400, detail="Unsupported Demucs model.")
    validate_source(request.source_url)
    job_id = str(uuid.uuid4())
    (JOBS_DIR / job_id).mkdir(parents=True, exist_ok=True)
    job = {
        "id": job_id, "status": "queued", "model": request.model,
        "source_name": Path(request.source_name).name[:180], "progress": 0,
        "error": None, "stem_files": {}, "metrics": None,
        "created_at": now(), "updated_at": now(),
    }
    with lock:
        jobs[job_id] = job
        persist(job)
    executor.submit(run_job, job_id, request.source_url, request.source_name, request.model)
    return public_job(job)


@app.get("/v1/jobs/{job_id}", dependencies=[Depends(auth)])
def read_job(job_id: str) -> dict[str, Any]:
    try:
        job_id = str(uuid.UUID(job_id))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Job not found.") from exc
    with lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found or expired.")
        return public_job(job)


@app.get("/v1/jobs/{job_id}/stems/{stem}", dependencies=[Depends(auth)])
def read_stem(job_id: str, stem: str) -> FileResponse:
    try:
        job_id = str(uuid.UUID(job_id))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Job not found.") from exc
    with lock:
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found or expired.")
        if job.get("status") != "succeeded":
            raise HTTPException(status_code=409, detail="This separation job has not completed.")
        path = job.get("stem_files", {}).get(stem)
    if stem not in MODELS.get(job["model"], []) or not path:
        raise HTTPException(status_code=404, detail="Stem not found.")
    file_path = Path(path).resolve()
    if (JOBS_DIR / job_id).resolve() not in file_path.parents or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Stem file not found.")
    return FileResponse(file_path, media_type="audio/wav", filename=f"{stem}.wav")

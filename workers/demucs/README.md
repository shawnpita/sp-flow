# SP-Flow self-hosted Demucs worker

Demucs runs in this separate service, not inside a Supabase Edge Function. The Edge Function remains the authenticated coordinator. The worker does not receive a user's Supabase JWT or service-role key; it receives only a short-lived signed URL for that user's private source audio.

## Models

- `htdemucs_6s`: vocals, drums, bass, other, guitar and piano.
- `htdemucs_ft`: vocals, drums, bass and other.
- `htdemucs`: vocals, drums, bass and other.

The worker chooses CUDA when PyTorch detects an NVIDIA GPU; otherwise it uses CPU. SP-Flow copies the completed WAV stems into the user's private `sp-audio-stems` bucket.

## Run the worker

1. Copy `.env.example` to `.env`.
2. Generate a secret with `openssl rand -hex 32` and put it in `WORKER_API_TOKEN`.
3. Keep `ALLOWED_SOURCE_HOSTS` set to this project's exact Supabase hostname.
4. Start the CPU image with `docker compose up -d --build`.
5. Put TLS in front of `127.0.0.1:8765`; the sample Caddyfile can be used with Caddy. Do not expose plain HTTP.
6. Verify `https://YOUR-WORKER-DOMAIN/healthz`.

For an NVIDIA host with NVIDIA Container Toolkit:
`docker compose -f docker-compose.yml -f docker-compose.cuda.yml up -d --build`.

The first job downloads model weights into the persistent `demucs-models` volume. Keep `MAX_WORKERS=1` until real tracks have been benchmarked for RAM and VRAM.

## Connect Supabase

Set these under Supabase Dashboard → Edge Functions → Secrets:

- `STEM_PROVIDER=self_hosted`
- `STEM_WORKER_URL=https://YOUR-WORKER-DOMAIN`
- `STEM_WORKER_TOKEN` to the same random value as `WORKER_API_TOKEN`

The Edge Function defaults to self-hosted. Replicate is used only if `STEM_PROVIDER=replicate` is set explicitly and its token is configured.

## Resource and privacy

A GPU is strongly recommended for longer tracks and six-stem work. CPU is supported but can be much slower. SP-Flow's local SCNet four-stem option remains available on capable browsers without remote inference. The worker requires a bearer token, allowlists source hosts, does not persist signed source URLs, and keeps completed files on its persistent volume for the configured retention window. Do not expose the worker token in browser code.

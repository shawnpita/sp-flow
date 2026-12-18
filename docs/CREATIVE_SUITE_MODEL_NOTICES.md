# Creative Suite image models and third-party notices

Creative Suite keeps the user's selected image and all editing pixels in the browser and local project storage. Model runtimes and model weights are downloaded from their public distribution URLs on first use, then may be retained by the browser's cache. User photos are not uploaded to these model providers.

## Background removal — MODNet

- Model: [Xenova/modnet](https://huggingface.co/Xenova/modnet)
- Purpose: portrait/person foreground matting.
- License listed by the model publisher: Apache-2.0.
- Published ONNX weights: about 25.9 MB for the standard quantized model.
- Runtime: [Transformers.js](https://github.com/huggingface/transformers.js).
- Limitation: this is portrait matting, not a universal object detector. It can struggle with complicated hair, transparent materials, overlapping subjects, and non-person objects.

The matte is applied to the original source pixels as an alpha channel; export as PNG to preserve transparency.

## Object removal and generative-style fill — LaMa

- Model: [othytenk/lama-int4-int8](https://huggingface.co/othytenk/lama-int4-int8)
- File: `lama_int4_int8_r4.onnx`, pinned to a model revision in the Creative Suite worker.
- Purpose: fill a selected region using surrounding image context.
- License listed by the publisher: Apache-2.0.
- Quantized model download: about 37 MB.
- Runtime: [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/).
- Execution: WebGPU when available, WebAssembly fallback otherwise.
- Original research: Suvorov et al., *Resolution-robust Large Mask Inpainting with Fourier Convolutions*, WACV 2022.
- Attribution: the model card requests credit for the Places2 training-data authors.

LaMa is an image inpainting model; it is not a guarantee of perfect reconstruction. It can hallucinate or repeat texture and may need a tighter mask or a second cleanup pass. It processes the image in overlapping 512 × 512 tiles to keep memory use bounded.

## Classical fallback — OpenCV

- Runtime: [OpenCV.js](https://docs.opencv.org/).
- Methods: Telea and Navier–Stokes inpainting.
- Purpose: fallback for local object removal when LaMa or its runtime cannot be loaded.
- Limitation: classical inpainting is strongest on relatively small selections and backgrounds with nearby texture/colour that can be propagated. It is not generative AI.

## Runtime and privacy notes

- Images are edited in the browser and saved to the project's local IndexedDB files.
- Public model/runtime downloads occur only when the relevant feature is first used.
- WebGPU availability varies by browser and device; the worker falls back to WASM/OpenCV.
- Low-memory devices receive a smaller working copy to reduce the risk of tab crashes.
- No paid API key or Supabase media-processing function is required for these image features.

Before redistributing or packaging model weights, review the upstream license and attribution notices linked above.

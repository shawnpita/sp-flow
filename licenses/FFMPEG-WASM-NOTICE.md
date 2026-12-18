# FFmpeg.wasm runtime notice

SP-Flow Converter loads the single-thread WebAssembly core from the pinned npm package
`@ffmpeg/core@0.12.10` only when a user requests a video or FFmpeg-backed audio conversion.

- Package: https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10
- Upstream project: https://github.com/ffmpegwasm/ffmpeg.wasm
- Runtime assets: https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/
- Declared package license: GPL-2.0-or-later
- GPL-2.0 license text: https://www.gnu.org/licenses/old-licenses/gpl-2.0.en.html

The FFmpeg WebAssembly runtime is fetched as a static engine asset. User-selected
media files are passed only to the local browser Worker and are not uploaded to the
CDN, SP-Flow server or Supabase by this converter.

The FFmpeg core is a third-party component; its licensing terms apply to that
component. Review the upstream package's license and distribution terms for your
deployment and use case.

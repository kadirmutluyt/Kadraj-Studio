# Kadraj Studio MVP

React + TypeScript + Vite → Tauri 2 commands → Python JSON-lines worker.

- `src/`: player, subtitle editor and preset controls. No remote services.
- `src-tauri/`: native file dialogs, scoped asset access, asynchronous process bridge.
- `engine/`: validated subtitle data, timing repair, Turkish ASR, FFmpeg render.
- `engine/alignment.py`: separate, optional stable-ts forced alignment mode; reuses local faster-whisper models, preserves source text and reports invalid/unconfirmed word timing. See `text-alignment.md`.
- `tests/`: timing/escaping tests and actual FFmpeg integration tests.
- `presets/`: portable versioned JSON presets.

Each job receives one JSON request on stdin and emits progress/result/error JSON lines on stdout. stderr is diagnostic only. Rust executes the worker on a blocking thread, never on the UI thread; Python invokes FFmpeg using argument arrays, never a shell. One UI job at a time prevents edits racing with export. Temporary render files live in context-managed directories. Preview cache is project-local in development. Model downloads require the explicit download action; transcription always uses local_files_only.

Canvas is 1080×1920. Default fit is contain with black padding; optional center crop is explicit. Subtitle size is canvas-relative, lower safe margin is 300 px. Original audio is encoded to AAC. Source is never overwritten.

Later packaging: freeze `engine/worker.py` with PyInstaller into a console worker, bundle it and FFmpeg/ffprobe with target-triple names using Tauri externalBin. Replace development interpreter resolution with resource/sidecar resolution, preserve JSON protocol. Put model/cache under app local data, ship licenses and review FFmpeg build licensing. Development-only native build is not a distributable installer until sidecars are bundled. Effects can be separate render graph modules; no effect functionality in MVP.

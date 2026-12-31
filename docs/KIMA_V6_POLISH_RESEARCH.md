# KIMA Desktop v6 — Deep Polish, Cowork, Code, Browser & Multimodal Video Research

This document synthesizes the **10 pre-implementation technical researches** performed before upgrading **KIMA Desktop** (`F:\kima-desktop`) across Built-in Browser security, real Windows Terminal streaming, Git workspace introspection, responsive zero-clipping CSS split views, inline suggestion popovers without layout shift, E2E test isolation, Gemini File API resumable video uploads, zero-FFmpeg client-side video thumbnail/keyframe extraction, `desktopCapturer` screen capture, and responsive 16:9 slide architecture.

---

## 1. Built-in Browser via Electron `<webview>` Partition & Isolation

- **Architecture**: Enable `webviewTag: true` exclusively in the trusted host `BrowserWindow` while locking down guest webviews with `partition="persist:kima-browser"`, `nodeIntegration: false`, and `contextIsolation: true`.
- **Main-Process Safety Enforcement**: Attach an `app.on('web-contents-created', ...)` guard in [main.ts](file:///F:/kima-desktop/electron/main.ts) inspecting `will-attach-webview` so any `<webview>` element has Node integration stripped, `contextIsolation` forced on, and `preload` stripped if untrusted.
- **Anti-Framing Resilience & Extraction**: Because `<webview>` renders inside an out-of-process Chromium guest frame rather than a DOM `<iframe>`, sites sending `X-Frame-Options: DENY` or restrictive `frame-ancestors` CSP headers load cleanly inside the embedded browser pane without blank blocks.
- **Ask KIMA About This Page**: The renderer triggers `webview.executeJavaScript(...)` cleanly to extract `document.title`, `location.href`, and trimmed `document.body.innerText` (`<=14,000` chars) and injects it as structured page context (`@Browser`) into Chat or Cowork.

---

## 2. Streaming Real Windows Terminal Output Without `node-pty`

- **Spawn Strategy**: On Windows (`win32`), invoke commands using `child_process.spawn(cmd, { shell: true, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })` inside a dedicated Main Process `TerminalManager`.
- **ANSI Escape Stripping**: Strip ANSI/VT color & cursor escape sequences cleanly using Node's native `util.stripVTControlCharacters()` (Node `>=20.12`) with regex fallback (`[\u001b\u009b]...`) before streaming chunks over IPC to React.
- **Clean Process Tree Termination**: Because `child.kill()` only terminates the wrapper `cmd.exe` on Windows, execute `execSync(\`taskkill /pid \${pid} /f /t\`, { stdio: 'ignore' })` on user Stop, session reset, and `app.on('before-quit')` to guarantee zero orphaned child `node`/`vite`/`tsc` processes.

---

## 3. Real Git Workspace Metrics in Node.js (Code Mode)

- **Commands Executed (`cwd` scoped, non-blocking `execFile` / safe timeouts)**:
  1. `git rev-parse --is-inside-work-tree`: Verifies Git repo presence without failing loudly in non-Git folders.
  2. `git branch --show-current` (fallback `git rev-parse --short HEAD` on detached HEAD): Yields exact branch pill label (e.g. `main`, `feature/studio-v6`).
  3. `git status --short`: Yields concise modified/staged/untracked status counts.
  4. `git diff --numstat` + `git diff --cached --numstat`: Sums tab-delimited `<additions>\t<deletions>\t<path>` lines while treating binary markers (`-`) as `0`, giving exact `+N -N` diff counters and per-file change previews in Code mode.

---

## 4. Responsive Zero-Overflow Split Panes in Tailwind CSS + React

- **Flex Min-Width Override**: Flex children default to `min-width: auto`, causing long filenames, URLs, or Markdown tables to push sibling panels off-screen horizontally. Every flex column/pane container must enforce `min-w-0 flex-1 overflow-x-hidden`.
- **Text & Code Containment**: Prose containers use `break-words [overflow-wrap:anywhere]` and block-level scroll containers (`overflow-x-auto max-w-full`) around `<pre>` and `<table>` elements so document prose never forces `scrollWidth > clientWidth`.
- **Contained Floating Toolbars**: Anchor floating formatting bars and magic menus inside the studio container (`max-w-[calc(100%-24px)]`, viewport-clamped popover bounds) and validate via `ResizeObserver` / E2E geometric bounds checks.

---

## 5. Non-Shifting Inline Suggestion Popovers Over Highlighted Passages

- **Inline Highlight Decoration**: Rather than prepending tall alert cards above the document body that push content down, highlight matching `targetText` passages directly inside rendered prose (`<mark>` / amber underline highlight with clickable `data-suggestion-id`) and show only a single compact top pill (`2 suggestions · Review`).
- **Floating Anchored Popover**: Clicking a highlighted span or stepping through the pill computes its `getBoundingClientRect()` (clamped inside the Studio pane) and renders a compact `position: fixed` popover card with explanation, replacement preview, `Apply`, and `Dismiss` buttons—zero DOM flow shift.

---

## 6. Strict E2E Test Isolation via `KIMA_USER_DATA_DIR`

- **Early Boot Override**: Before `app.whenReady()` or database initialization in [main.ts](file:///F:/kima-desktop/electron/main.ts), check `process.env.KIMA_USER_DATA_DIR`. When present, resolve and create that folder and invoke `app.setPath('userData', resolvedPath)` + optional `sessionData` redirection.
- **Safety Invariant**: [storage.ts](file:///F:/kima-desktop/electron/storage.ts) derives `dbPath` exclusively from `app.getPath('userData')`, guaranteeing `verify_kima_v6.mjs` never modifies, seeds, or corrupts `%APPDATA%\KIMA\kima_local.db`, real user Google profiles, DPAPI secrets, or real chat history.

---

## 7. Gemini File API Resumable Upload & Hybrid Video Dispatch

- **Size-Tiered Video Routing**:
  - **Small Videos (`< 18 MB`)**: Read base64 bytes directly and transmit as inline `inlineData: { mimeType, data }` for sub-second turn latency.
  - **Large Videos (`>= 18 MB`)**: Initiate Google Gemini **File API Resumable Upload** against `https://generativelanguage.googleapis.com/upload/v1beta/files`:
    1. `POST` with `X-Goog-Upload-Protocol: resumable`, `X-Goog-Upload-Command: start`, `X-Goog-Upload-Header-Content-Length`, `X-Goog-Upload-Header-Content-Type`, capturing response header `X-Goog-Upload-Url`.
    2. `PUT`/`POST` binary stream/buffer with `X-Goog-Upload-Command: upload, finalize` and `X-Goog-Upload-Offset: 0` (live UI status: `Uploading video`).
    3. Poll `GET https://generativelanguage.googleapis.com/v1beta/{file.name}` until `state === 'ACTIVE'` (live UI status: `Processing frames` -> `Ready`).
    4. Pass `{ fileData: { mimeType, fileUri } }` inside `contents[].parts[]` so Gemini analyzes visual frames, on-screen UI/text, and audio timestamps (`MM:SS`) end-to-end.
    5. Cleanup in `finally`: `DELETE https://generativelanguage.googleapis.com/v1beta/{file.name}` after generation finishes so temporary server files never linger.

---

## 8. Zero-FFmpeg Video Thumbnail & Keyframe Extraction in Renderer

- **Pure Chromium HTML5 `<video>` + `<canvas>`**: Create an off-DOM `<video>` pointed at a temporary `URL.createObjectURL(file)`, wait for `loadedmetadata` (`duration`, `videoWidth`, `videoHeight`), seek to `Math.min(1.0, duration * 0.15)`, await the `seeked` event, draw onto a scaled `<canvas>` (`<= 480px` width), and export a crisp `image/jpeg` (`0.78`) thumbnail immediately for the purple video card in both Composer and ChatView.
- **Cross-Provider Video Keyframes**: For non-Gemini providers (Anthropic, OpenAI, OpenRouter, Ollama), extract up to **6 evenly spaced keyframes** (`00:00`, `20%`, `40%`, `60%`, `80%`, `95%`) stamped with `MM:SS` captions as JPEG frames—zero Python, zero external `ffmpeg.exe` required.
- **Interactive Timestamp Badges**: Detect `[MM:SS]` / `MM:SS` citations in assistant replies whenever a video attachment exists in the conversation and render clickable blue/purple timestamp chips that open a compact inline `<video>` preview modal seeking directly to `currentTime = seconds`.

---

## 9. Instant Screen Capture via Electron `desktopCapturer`

- **Main-Process Capture Handler**: Register `files:capture-screen` (plus optional window enumeration) calling `desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 1920, height: 1080 } })`.
- **Clean Integration**: Minimize capture friction by grabbing the primary display screenshot cleanly (optionally letting the user pick primary display vs active window or one-click primary capture), converting `source.thumbnail.toPNG()`, inspecting/storing it through `fileInspector`, and attaching it directly as a white-bordered image thumbnail card (`Screen Capture ...png`) in `PromptComposer`.

---

## 10. Balanced 16:9 Presentation Layouts, Fulscreen Present & HTML Export

- **Fluid Container Geometry**: Avoid overflowing fixed pixel typography inside 16:9 slide frames by pairing `aspect-video` with bounded padding, `min-w-0`, max line clamp/wrap guards, aligned bullet indicators (`items-start` instead of top-offset dots), and 4 curated enterprise themes: **Pine & Cream**, **Charcoal Minimal**, **Editorial Warm**, and **Midnight Tech**.
- **Non-Colliding `@KIMA Comment` Popover**: Anchor the slide comment box right-bottom/toolbar-adjacent inside safe margins with `z-30` without covering the main slide header, preserve version switcher (`v1, v2, v3...`), fullscreen `Present` mode (`ArrowLeft`/`ArrowRight`/`Escape`), slide thumbnails strip, and single-file interactive HTML deck export (`min(100vw, 177.78dvh)`).

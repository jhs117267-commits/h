# KIMA Desktop — Studio, Cowork Mode, Multimodal Inspector & Automation Research Report (10 Focused Searches)

## 1. Executive Summary
This document synthesizes the 10 pre-implementation architectural studies completed before building KIMA Desktop's **Chat | Work Dual Workspace**, **Smart File/Video Inspector**, **KIMA Studio Split-Screen** (**Docs**, **Slides**, **Live Preview**, **Code Diff** + versioning), **Wave-2 OAuth MCP Connectors** (**Figma**, **Supabase**, **Vercel**, **Linear**, **Sentry**, **Playwright Browser**), and **Background Task Scheduler (Automations)** inside `F:\kima-desktop` with **zero Python** and **zero hardcoded secrets**.

---

## 2. Synthesis of 10 Engineering Studies

### Study 1 — Interactive Docs Editor & Inline Selection Prompt (`window.getSelection()`)
- Anchor a floating React prompt bar (`position: fixed`) to `window.getSelection().getRangeAt(0).getBoundingClientRect()` inside the Docs surface, flipping vertically when near top bounds.
- Capture text selection offsets / exact quote on `mouseup`/`keyup`, guard `onMouseDown={(e) => e.preventDefault()}` on buttons inside the floating bar so clicking **Ask KIMA** or **Apply** never collapses the active selection prematurely.

### Study 2 — Interactive 16:9 Slide Deck Canvas & Standalone HTML Export
- Render an `aspect-video` 16:9 stage with scalable `zoom` (`45%`–`125%`), editable inline title/subtitle/bullet fields, inline layout presets (`cover`, `cards`, `split`, `bullets`), a horizontal bottom thumbnail strip (`1, 2, 3...`), full-screen `Present` mode (`ArrowRight`/`ArrowLeft`/`Escape`), `@KIMA` slide pin comments, and single-file standalone `.html` serialization with embedded dark presentation CSS + keyboard deck switcher.

### Study 3 — XSS-Safe Sandboxed Live Preview (`iframe` + `sandbox="allow-scripts"`)
- Isolate AI-generated HTML, SVG, and Mermaid diagrams strictly inside `<iframe sandbox="allow-scripts" srcDoc={...} />` with **no** `allow-same-origin` and **no** `allow-top-navigation`.
- Because `allow-same-origin` is omitted, scripts run inside a null/unique origin container completely unable to reach `window.parent`, IndexedDB, localStorage, or Electron IPC `window.kimaAPI`.

### Study 4 — Pure Node.js Unified Diff, Atomic File Write, Backup & Undo
- Parse/compute line-by-line hunks in pure TypeScript (`electron/studio/codeDiffEngine.ts`), display `-`/`+` line highlights inside Studio Diff view, write backups to timestamped shadow snapshots (`${userData}/diff_backups/`) prior to atomic `.tmp` + `fs.renameSync` commits, preserve original CRLF/LF endings, enforce Project workspace boundary checks + Write-Action Approval Gate, and support one-click **Undo**.

### Study 5 — Pure Node/JS Magic-Byte Verification & Multi-Format Extraction (Zero Python)
- Read the initial 4 KB file header buffer (`node:fs/promises`) to verify true signatures:
  - `%PDF` (`25 50 44 46`) for PDF,
  - `PK\x03\x04` (`50 4B 03 04`) for ZIP / DOCX / XLSX / PPTX containers (`jszip` inspects `word/document.xml`, `xl/worksheets/*.xml`, `ppt/slides/*.xml`, or nested archive entries),
  - PNG / JPEG / WEBP / GIF / SVG image headers + natural width/height parsing,
  - MP4 (`ftyp`), WEBM/MKV (`1A 45 DF A3`), MOV (`ftypqt`), MP3 (`ID3`/frame sync), WAV (`RIFF`),
  - Text/code UTF-8 null-byte validation + size guard.

### Study 6 — Multimodal Video & Image Pipeline via Gemini `v1beta`
- Send images and size-bounded videos (`MP4`/`WEBM`/`MOV`, up to 18 MB inline) natively via Gemini `inlineData: { mimeType, data }` alongside structured prompt guidance requesting scene/timestamp (`MM:SS`), visual palette, OCR, and audio/event observations; fall back gracefully with concise duration/metadata summaries for oversized videos.

### Study 7 — Background Electron Task Scheduler & Native Windows Toast Notifications
- Execute cron/interval/one-shot schedules inside Electron Main Process (`electron/scheduler/taskScheduler.ts`) backed by SQLite `scheduled_tasks` and `task_runs`, remaining alive when minimized to System Tray.
- Use Electron's `Notification` API (`com.kima.desktop` AUMID already configured) to dispatch native Windows Toast notifications on completion or failure, clicking focuses the main window and opens the completed result.

### Study 8 — Wave-2 Official MCP OAuth 2.1 Endpoints
- Connect **Figma** (`https://mcp.figma.com/mcp`), **Supabase** (`https://mcp.supabase.com/mcp`), **Vercel** (`https://mcp.vercel.com`), **Linear** (`https://mcp.linear.app/mcp`), and **Sentry** (`https://mcp.sentry.dev/mcp`) through `KimaMcpOAuthProvider` (`electron/mcp/mcpOAuth.ts` with RFC 9728 discovery + PKCE S256 + Dynamic Client Registration + DPAPI token persistence) plus optional Personal Access Token fallback inside **Configure**.

### Study 9 — Playwright Browser Local Bridge Process Hygiene on Windows
- Configure **Playwright Browser** (`npx.cmd -y @playwright/mcp@latest`, `Local Bridge · By Microsoft`) with clear guided setup, isolated default environment, `windowsHide: true`, and `taskkill /pid <PID> /T /F` termination on disconnect and `before-quit` so Chromium child trees never leak on Windows.

### Study 10 — SQLite WAL + FTS5 Schema Evolution (`artifacts`, `comments`, `attachments`, `scheduled_tasks`, `task_runs`)
- Enable `PRAGMA foreign_keys = ON;`, store immutable artifact snapshots (`artifact_versions` `v1, v2, v3...`), index `artifacts` titles and bodies via `artifacts_fts` FTS5 triggers, link inline/pin suggestions in `artifact_comments`, record inspected file metadata in `attachments`, and persist automation state/history in `scheduled_tasks` + `task_runs` with `ON DELETE CASCADE`.

# KIMA Desktop — 70-Point Mega Architecture & Engineering Research

> Prepared for **KIMA Desktop** (`F:\kima-desktop`). Zero Python (`0 .py`), warm-charcoal palette (`#191918`, `#141413`, `#242422`, `#222220`), crisp white `#F5F5F4` icons, isolated tests via `KIMA_USER_DATA_DIR`, and unified clean **KIMA** brand identity without version tags (`v4`/`v5`/`v6`/`v7`) in the UI.

---

## Track 1 (10 Checkpoints): UI Hygiene, Mode Isolation, Layout Safety & Privacy

1. **Zero Version Tags Across UI & Window Titles**: Strip any version badges (`v4`, `v5`, `v6`, `v7`, `Beta` where undesired in primary branding) from visible headers, titles, placeholders, and cards so the brand reads cleanly as **KIMA**.
2. **Tri-Mode Isolation (`Chat | Cowork | Code`)**: Keep the top-left 3-icon switcher strictly separated — each mode owns its dedicated sidebar items, session filter (`workspaceMode`), empty state, and composer behavior.
3. **Closed Right Pane on Empty/New Sessions**: Enforce `rightPaneOpen === false` on initial boot, mode transitions, and new sessions across `Chat`, `Cowork`, and `Code`. Open `Developer Workspace`, `CoworkRightPane`, or `KimaStudioPane` only on explicit user click or real output generation.
4. **Responsive Auto-Collapse Sidebar (`< 1440px`)**: Whenever any right pane (`KIMA Studio`, `Developer Workspace`, `Cowork` progress drawer) opens while `window.innerWidth < 1440`, auto-collapse the left sidebar to protect central reading width (`min-w-0`).
5. **Zero-Overflow `PromptComposer`**: Apply `whitespace-nowrap shrink-0` to `Auto accept edits`, `KIMA Pro Medium`, mic, queue/steer, voice orb, and send controls; bind flex parents with `min-w-0 overflow-hidden` so zero buttons clip or wrap outside the rounded border.
6. **Hide Recents Privacy Toggle**: Provide a compact eye toggle (`Hide Recents` / `Show Recents`) in the left sidebar above recent sessions so screen-sharing or presentations instantly mask conversation history.
7. **Autonomous Backend Tools (Zero UI Slash Commands)**: Remove `/` popover and `"Type / for commands"` placeholders completely; route web search, code inspection, project indexing, and Windows control autonomously inside `orchestrator.ts` & `toolDispatcher.ts`.
8. **Preserve Smart `@` Mentions**: Keep `@` mention autocomplete active (`@Browser`, connected connectors like `@Gmail`/`@Drive`, and indexed project files).
9. **2-Panel Default in `Code` Mode**: Open `Developer Workspace` with `['diff', 'terminal']` by default; `Preview`, `Tasks`, and `Plan` remain toggleable via the `Panels` dropdown.
10. **Dark Custom Scrollbars & Terminal Top Padding**: Apply global `#191918` track / `#2e2e2c` thumb webkit + standard scrollbar styling and `pt-3` padding inside the Terminal viewport so the first output line is never clipped.

---

## Track 2 (10 Checkpoints): Autonomous Brain, Parallel Sub-Agents, Queue/Steer & KIMA Pulse

11. **Dynamic Reasoning Depth Auto-Routing**: Let `orchestrator.ts` elevate effective depth internally for multi-file engineering, research, or verification prompts even without manual slash commands.
12. **Parallel Sub-Agents Execution (2–4 Workers)**: Decompose composite prompts into parallel async sub-tasks via `Promise.allSettled`, persisting real child `Conversation` threads (`isSubagent: true`, `parentConversationId`) inside SQLite.
13. **Interactive Sub-Agent Cards (`Created chat` + `Open chat`)**: Render compact sub-agent status cards in the parent stream with live running/completed indicators and one-click `Open chat` navigation, plus live spinner indicators in the Sidebar.
14. **Collapsible Sub-Steps Inside `ThinkingBlock`**: Keep intermediate sub-agent traces cleanly folded inside `ThinkingBlock` to maintain visual calm.
15. **Non-Blocking Message Queue (`Queue`)**: When the user submits a prompt during active streaming, buffer it inside a floating queued bar right above `PromptComposer` with Edit/Remove/Send-next actions.
16. **Mid-Stream `Steer` Redirection**: Provide a `Steer` button on queued items that passes immediate steering context via IPC (aborting only the stale completion pass and seamlessly redirecting the active goal with prior context preserved).
17. **Goal Mode (`+` Menu Toggle)**: When enabled, capture explicit measurable success criteria (`goalCriteria`) and run a bounded observe-verify loop (`maxIterations <= 3`) inside `orchestrator.ts` until verification succeeds or stops cleanly.
18. **Interview Me First (`+` Menu Toggle)**: Enforce a clarifying-question-first phase where KIMA asks targeted structured questions (`3–4` concise points) to reach `>=95%` specification confidence before generating heavy deliverables or editing files.
19. **Proactive `KIMA Pulse` Monitor**: Inspect local scheduled tasks plus already-connected Calendar/Gmail connectors (strictly read-only when authenticated; zero fake data) to detect overlapping deadlines, schedule conflicts, or urgent follow-ups.
20. **1-Click `KIMA Pulse` Resolution Actions**: Surface a calm collapsible `Pulse` badge/drawer in Sidebar/Header listing real conflicts or pending task digests with instant `"Resolve in Chat"` / `"Open Schedule"` action buttons.

---

## Track 3 (10 Checkpoints): Deep Video & Audio Studio (Zero FFmpeg)

21. **Canvas Visual Filmstrip Timeline**: Extract `8–12` even temporal thumbnails via HTML5 `<video>` + `<canvas>` (`extractVideoFilmstrip`) in pure Chromium without Python or external FFmpeg binaries.
22. **Interactive `[MM:SS]` Chapter Scrubber**: Pair extracted segments with clickable `[MM:SS]` chapter pills synced dynamically to `videoRef.currentTime` and highlighting the active segment during playback.
23. **Variable Playback Speed (`0.5x`–`2.0x`)**: Support smooth speed presets (`0.5x`, `1x`, `1.25x`, `1.5x`, `2x`) directly inside `KimaVideoStudio.tsx`.
24. **High-Resolution Frame Capture (`Ask KIMA about this frame`)**: Capture the exact current paused/scrubbed frame onto an offscreen canvas at full native dimensions (`max 1280px` JPEG), timestamp it (`[MM:SS]`), and attach it straight to chat for pixel-level inspection.
25. **Screen Recording Bug Hunter Mode**: Compare before/after frames across timestamps in a screen recording to highlight UI state changes, error modals, console trace flashes, and exact time windows of failures.
26. **Pure Node.js YouTube Metadata & Transcript Fetcher**: Parse YouTube `watch?v=` / `youtu.be/` URLs in Electron Main Process (`electron/files/youtubeInspector.ts`) using `fetch` + HTML `ytInitialPlayerResponse` caption-track JSON/XML extraction with zero Python (`yt-dlp` unnecessary).
27. **Auto-Ingest YouTube Sources into Studio**: Treat attached YouTube URLs as rich source cards (`Video · YouTube`) with extracted title, channel, duration, timestamped transcript segments, and chapter navigation inside `KimaVideoStudio`.
28. **Audio Attachment Support (`MP3 / WAV / M4A / OGG`)**: Inspect magic bytes/headers and render a custom Web Audio API interactive waveform player inside `KimaVideoStudio` with time scrubbing and Gemini multimodal audio dispatch.
29. **Inline Video/Audio Timestamp Links in Chat**: Render clickable `[MM:SS]` pills anywhere in assistant Markdown that open `KimaVideoStudio` directly at that exact second.
30. **Automatic Resumable Upload Guard**: Route media `>=18MB` through `videoAnalyzer.ts` Gemini File API resumable upload with `ACTIVE` polling and automatic remote deletion after analysis.

---

## Track 4 (10 Checkpoints): Record a Skill, Dark Sketch Canvas & Live Voice Integration

31. **`Record a Skill` Screen Workflow Capture (`+` Menu)**: Trigger multi-step `desktopCapturer` snapshots (`Start Recording` -> capture keyframes + active window titles -> `Stop & Analyze`), sending the sequence to KIMA to synthesize a structured reusable Skill (`SKILL` playbook + optional `kima-control.exe` steps).
32. **Replayable & Schedulable Recorded Skills**: Persist recorded skills in SQLite (`recorded_skills` / `skills`) so users can invoke `"Run Skill"` once or promote them directly to a scheduled Automation.
33. **`Sketch` Dark Canvas Modal (`+` Menu)**: Build an interactive dark `#141413` HTML5 `<canvas>` drawing studio (`KimaSketchModal.tsx`) supporting freehand pen, rectangle/wireframe guide, eraser, brush color swatches (`#F5F5F4`, `#60A5FA`, `#10B981`, `#F59E0B`, `#E14D6A`), Undo/Clear, and one-click `Attach Sketch`.
34. **Instant UI-to-Code Sketch Dispatch**: Export drawn PNGs (`image/png`) directly into `PromptComposer` attachments so multimodal reasoning turns wireframes directly into live HTML/React/Tailwind deliverables.
35. **Embedded Horizontal Voice Dictation Waveform**: Replace floating popovers with an inline crisp horizontal Web Audio frequency bar inside `PromptComposer` during live dictation, featuring instant `Stop` and `Send Now` buttons.
36. **Bilingual Dictation (`EN` / `AR`)**: Preserve one-tap Arabic (`ar-SA`) and English (`en-US`) SpeechRecognition switching inside the composer waveform bar.
37. **Ambient `Live Voice Orb` Dock**: Render a glowing responsive audio orb docked smoothly beneath the active conversation during live voice mode using Web Audio amplitude pulsing.
38. **Barge-In / Interruptible Speech**: Allow clicking/speaking during `Live Voice Orb` TTS output to immediately cancel `speechSynthesis` and capture the new user voice query.
39. **Screen-Aware Voice Context Toggle**: Include an optional `"Share screen with Voice"` toggle on the `Live Voice Orb` that attaches a fresh `desktopCapturer` frame with each spoken turn so KIMA answers about whatever is on screen.
40. **Strict Hardware Cleanup**: Immediately release `MediaStream` tracks, `AudioContext`, and recording intervals on close/unmount (`track.stop()`, `audioCtx.close()`).

---

## Track 5 (10 Checkpoints): Cowork Excel/Output Studio, Identity Files & Code Security Audit

41. **Pure-JS XLSX / CSV / Output Sheet Studio (`KimaSheetPane.tsx`)**: Parse and generate multi-sheet spreadsheets using `jszip` + XML (`xl/worksheets/sheet*.xml`, `sharedStrings.xml`, pure TS `.xlsx` writer — zero heavy native bindings and zero Python), displaying color-coded priority/status pills (`High`, `Medium`, `Low`, `Done`, `Blocked`) and column sorting.
42. **Multi-Tab Sheet Switching & Real Disk Export**: Allow switching workbook sheets inside `KimaStudioPane` and exporting formatted `.xlsx` or `.csv` directly into the active project's `Output/` directory.
43. **2-Section `CoworkRightPane` (`Progress` + `Working folders`)**: Refactor `CoworkRightPane` into numbered live execution `Progress` steps and an interactive expandable `Working folders` tree reading real workspace directory contents via IPC (`workspace:list-tree`).
44. **3 Persistent Identity & Style Markdown Profiles (`About Me`, `Brand Voice`, `Working Preferences`)**: Store editable user/workspace style files in SQLite / workspace config and inject them automatically into the reasoning system prompt.
45. **Cumulative Project Memory (`project_memories`)**: Track per-project conventions, past bug root causes, and structural decisions separately from global memories.
46. **Self-Learning Skills Suggestions**: After successful multi-step workflows, allow KIMA to emit an optional subtle `"Save workflow as Skill"` card that saves repeatable instructions with one click.
47. **1-Click `Security & Code Review Audit` in `Code` Mode**: Add a dedicated action in `Code` header / `CodeWorkspacePane` inspecting dirty files + key workspace files for secret leaks, unsafe `eval`/`innerHTML`, missing IPC input checks, TypeScript gaps, and architectural improvements.
48. **Actionable Audit Remediation**: Present findings inside `Execution Plan` / `Diff` with per-finding `"Fix with KIMA"` action triggers.
49. **Dirty-Tree Live Watch & Git Status**: Reflect git branch (`main`), `+N -N` delta badges, staged/unstaged status, and one-click local commit cleanly.
50. **Compact Panel Chrome**: Keep Diff collapsed-hunk foldouts (`... N unmodified lines`) and clean Terminal output spacing (`pt-3`).

---

## Track 6 (10 Checkpoints): Notebook Research Intelligence & Multimedia Studio Suite

51. **Auto-Title, Source Brief & 3 Suggested Questions**: Whenever 1+ sources are attached to a conversation/project, generate a concise source briefing card with an auto-summary and 3 clickable follow-up starter questions.
52. **Interactive Source Checkboxes**: Provide per-source enable/disable checkboxes in the Sources drawer/card so users precisely scope which documents/URLs participate in the next prompt and Studio generation.
53. **`Auto-Label` Source Classifier**: Analyze selected sources and assign crisp semantic tags (`Spec`, `Dataset`, `Transcript`, `Codebase`, `Reference`) automatically via one click.
54. **1-Click `Save to Note` Under Assistant Messages**: Render a `Save to Note` action button under assistant replies that persists structured notes into SQLite (`project_notes` / `artifacts` kind `'doc'`) for reuse as sources.
55. **Source-Grounded Domain/File Citation Pills**: Parse inline citations (`[src:domain.com]` or `[file:name]` / `[1]`) into sleek clickable pills displaying site/file name rather than raw URLs.
56. **Hover Quote Preview & Click-to-Jump Excerpt**: Hovering a citation pill shows the exact verbatim grounded snippet; clicking opens the matching document/URL tab right at the excerpt.
57. **No-Hallucination Fact & Number Guardrail**: Validate numeric figures (`$`, `%`, counts, dates) emitted during `Deep Research`, reports, slides, and infographics against retrieved source/attachment text, flagging ungrounded numbers internally before finalizing output.
58. **Interactive SVG Mind Map (`KimaMindMapPane.tsx`)**: Render hierarchical JSON mind maps with smooth SVG curved Bézier links, drag-pan, zoom (`50%`–`180%`), branch expand/collapse, and clicking any node to prefill `"Explore node: <label>"` in chat.
59. **Interactive Study Tools (`Flashcards`, `Quiz`, `Infographic`, `Sites`, `Comics`)**:
    - `KimaFlashcardsPane.tsx`: 3D card flip (`Space` shortcut), `1 / N` progress counter, `Got it / Review`, and `Explain` in chat.
    - `KimaQuizPane.tsx`: Interactive MCQs, instant grading, source-grounded `Hint` reveal, and explanation drawer.
    - Dedicated visual generators in `KimaStudioPane` (`Infographic` fact-guarded SVG/HTML cards, interactive responsive `Sites`, and paneled visual `Comics`).
60. **`Audio Overview` Two-Host Player with Live Interruption**: Synthesize a two-voice scripted discussion (`Host A` / `Host B`) playable via Web Speech synthesis with `1x / 1.25x / 1.5x / 2x` speed selector, waveform progress, and an `Interrupt & Ask` ("Join") button that pauses playback to ask a grounded follow-up question and resumes cleanly.

---

## Track 7 (10 Checkpoints): Power-User Versioning, Branching, Pop-Out Windows & Context Metering

61. **Conversation Branching (`Branch from here`)**: Add a `Branch from here` action on any user/assistant message creating a new child conversation up to that message index.
62. **`Continued from chat` Lineage Divider**: Render an inline clickable lineage divider (`Continued from <parent title>`) inside branched chats to jump cleanly back to the parent thread.
63. **1-Click Shadow Code Checkpoints (`workspace_checkpoints`)**: Automatically snapshot targeted files before AI code edits and expose manual `+ Checkpoint` and `Rewind` buttons inside `Code` / `Diff` (`git` + shadow file snapshot backup with atomic rollback).
64. **Pop-Out Floating Studio Window (`Pop-Out` / `Pin on Top` / `Dock Back`)**: Spawn a secure secondary Electron `BrowserWindow` (`sandbox: false`, `contextIsolation: true`, `nodeIntegration: false`) loading `#popout=<artifactId>` synchronized via Main-process IPC, with `alwaysOnTop` toggle and seamless `Dock Back` into the main split pane.
65. **Workspace `.kimarules` Enforcement**: Automatically read `<workspaceRoot>\.kimarules` during folder binding, project indexing, and `orchestrator.ts` prompt assembly so repo-specific engineering/formatting rules always apply.
66. **Smart Context & Token Meter**: Display live estimated context window occupancy + session token counter quietly in the workspace header/status bar without bloating the minimal composer.
67. **1-Click `Compact & Summarize`**: Condense older conversation turns into a crisp structured memory/summary block inside SQLite + active history when context gets large, freeing context window cleanly.
68. **Strict Main-Renderer Data Separation**: Keep all `.env` keys (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), SQLite handles, and native `kima-control.exe` execution strictly in Electron Main.
69. **Strict Zero-Python & Zero-Forbidden-String Enforcement**: Maintain `0 .py` files, `0` raw `STDIO`/`SSE`/`Streamable HTTP` strings in UI, `0` `"Type / for commands"` strings, and `0` version tags (`v4`–`v7`) across `src/`.
70. **100% Isolated E2E Verification (`KIMA_USER_DATA_DIR`)**: Execute automated Chromium CDP verification against a clean temporary userData folder proving `realUserDbUntouched: true`, `LEAKED_PROCS=0`, `consoleErrors: []`, and `10` visually verified screenshots zipped into Desktop.

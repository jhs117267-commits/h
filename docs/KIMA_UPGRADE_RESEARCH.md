# KIMA Desktop — Phase 1 Upgrade Research & Architectural Decisions

## 1. Streaming Natural Reasoning Prose Across LLM Providers

### Findings
- **Gemini (`streamGenerateContent?alt=sse`)**: Emits candidate parts where internal chain-of-thought is marked `part.thought === true` and final prose has `thought` omitted or `false`, governed by `generationConfig.thinkingConfig` (`thinkingLevel: "minimal" | "low" | "medium" | "high"`, `includeThoughts: true`).
- **Anthropic Claude (`/v1/messages`, `stream: true`)**: Emits `content_block_delta` events with `delta.type === "thinking_delta"` (`delta.thinking`) before switching to `delta.type === "text_delta"` (`delta.text`).
- **OpenAI / OpenRouter / DeepSeek (`chat/completions`, `stream: true`)**: OpenAI-compatible reasoning streams provide `delta.reasoning_content` (or `delta.reasoning`) separately from `delta.content`.
- **Local Ollama (`/api/chat`, NDJSON stream)**: Emits `message.thinking` on supported reasoning builds or inline `<think>...</think>` tags inside `message.content` that can be parsed deterministically during streaming.

### Architectural Decision
- Remove all static/robotic checklist rows (`Intent analysis`, `Memory recall`, `Task decomposition`, `Edge-case check`, `Planning strategy`, `Formatting output`) from `ThinkingBlock.tsx` and `orchestrator.ts`.
- Stream **natural flowing reasoning prose** directly into `ThinkingBlock.tsx` word-by-word via `requestAnimationFrame` batching, paired with a live timer (`Thinking 1.8s` -> `Thought for 4.2s`).
- Build `electron/engine/envLoader.ts` to auto-discover `.env` credentials (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `OLLAMA_URL`) without any external API key settings UI.
- Differentiate the 5 effort tiers (`Low`, `Medium`, `High`, `Extra`, `Max`) concretely via provider `thinkingConfig`, system-level analytical depth directives, real web research / workspace indexing integration, and multi-pass critique verification on `Extra` / `Max`.

---

## 2. Autonomous Local Workspace Indexing & SQLite FTS5 Memory

### Findings
- Modern coding assistants (Cursor, Claude Code) overcome session amnesia using **SQLite + WAL + FTS5** virtual tables synchronized via SQLite triggers for sub-millisecond BM25 keyword and symbol search across local codebases and historical observations.
- Manual Key/Value memory UIs create friction; automatic extraction paired with key-level conflict resolution (`active` / `superseded` / `deleted`) keeps memory concise, accurate, and zero-maintenance.

### Architectural Decision
- Create `electron/workspace/workspaceIndexer.ts` to walk selected project directories (skipping `node_modules`, `.git`, `dist`, `dist-electron`, binary artifacts), extract file summaries/symbols/imports, detect project stack (`package.json`, `tsconfig.json`), and index into `workspace_files` + `workspace_files_fts` (`FTS5`) in SQLite.
- Delete `MemoryModal.tsx` (manual Key/Value form) and `SettingsModal.tsx` (unused external settings UI), clean out any dummy test records, and upgrade `memoryRecall.ts` so KIMA autonomously extracts and updates project architecture, workspace path, user preferences, and resolved bug patterns—displaying a clean read-only expandable `Memory updated` badge while strictly persisting nothing in **Temporary Chat**.

---

## 3. Live Node.js Web Search & Citation Injection

### Findings
- Executing live web search via Node.js `fetch` + `cheerio` inside the Electron Main process against DuckDuckGo HTML (`https://html.duckduckgo.com/html/?q=...`) avoids browser CORS issues, headless browser overhead, and renderer exposure.
- Stripping `uddg=` redirect wrappers extracts clean canonical source URLs, titles, and snippets for direct inclusion in reasoning and cited Markdown responses.

### Architectural Decision
- Build `electron/tools/webSearch.ts` powered by Node `fetch` + `cheerio`, wired to `/research` and available automatically on `Max` effort when fresh facts or external documentation are needed.

---

## 4. Reliable Windows `OTAVR` Automation Loop (`Observe -> Think -> Act -> Verify -> Recover`)

### Findings
- Fire-and-forget UI automation fails under Windows DPI scaling, transient focus loss, and asynchronous UI updates.
- Reliable control requires an explicit **Observe -> Think -> Act -> Verify -> Recover** loop:
  1. **Observe**: DPI-aware screen capture (`PerMonitorV2`) + foreground window inspection + `UIAutomationClient` subtree (`Name`, `ControlType`, `BoundingRectangle`, `AutomationId`).
  2. **Think**: Evaluate delta from previous step and choose targeted coordinate/UIA/hotkey action.
  3. **Act**: Force window focus cleanly (`AttachThreadInput` + `SetForegroundWindow`), smooth-eased `SendInput` (`MOUSEEVENTF_VIRTUALDESK`), or `KEYEVENTF_UNICODE` typing (supporting Arabic + English).
  4. **Verify**: Re-snapshot screen/window state after execution to verify the expected transition occurred.
  5. **Recover**: Retry focus, adjust target coordinates, or switch to keyboard fallback if state did not advance.

### Architectural Decision
- Upgrade `electron/native/KimaControl.cs` (`kima-control.exe`) with `ForceSetForegroundWindow` (by title/handle), `PerMonitorV2` DPI awareness, `UIAutomationClient` element extraction, and a 15ms hardware kill switch (`GetAsyncKeyState(VK_ESCAPE)` + manual mouse velocity guard).
- Upgrade `electron/control/agentLoop.ts` to run a bounded multi-step OTAVR loop with visual verification after each step, live status bubbles in the `Alt + Space` floating overlay, and muteable offline Windows TTS guidance.

---

## 5. Electron IPC Hardening, Smart Auto-Scroll & Memory Leak Prevention

### Findings
- **Smart Auto-Scroll**: Comparing `scrollHeight - scrollTop - clientHeight <= threshold` keeps chat pinned to bottom only while the user is already near the bottom; scrolling up immediately pauses auto-scroll so reading history is never interrupted.
- **IPC Cleanup & `AbortController`**: Main-process `Map<string, AbortController>` paired with `try/finally` cleanup and explicit renderer `removeListener` unsubscribe callbacks prevents listener leaks and cancels in-flight SSE streams instantaneously on `Stop` or `Escape`.

### Architectural Decision
- Update `ChatView.tsx` with `pb-24` bottom clearance (eliminating overlap behind the sticky composer) and threshold-based smart auto-scroll.
- Add hover message actions (`Copy`, `Regenerate`, `Edit & Resend`), code-block line numbers + `Copy`, and global in-app shortcuts (`Ctrl+N`, `Ctrl+K`, `Escape`).

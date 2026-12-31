# KIMA Desktop — MCP, Google OAuth & Beta Platform Research Report (30 Focused Searches)

## 1. Executive Objective
Upgrade **KIMA Desktop** (`F:\kima-desktop`) into a unified Beta desktop AI platform featuring native Google OAuth 2.0 authentication (without an external auth backend), a production **Model Context Protocol (MCP)** engine powered by `@modelcontextprotocol/sdk` (supporting local `stdio`, remote `StreamableHTTP` / `SSE`, **Roblox Studio**, **Unity**, **GitHub**, and everyday connectors), structured multi-project workspaces (**Projects**), token metering on a clean **Free Beta** tier abstraction, and a tailored **Settings** modal—all strictly in **TypeScript, React, Vite, Tailwind CSS, Node.js, Electron IPC, SQLite (`node:sqlite`), and C# Win32/UIA** with **zero Python**.

---

## 2. Synthesis of 30 Technical Research Areas

### 2.1 Model Context Protocol (`@modelcontextprotocol/sdk`) & LLM Tool Bridging (Searches 1–3, 11–12, 22–23, 28)
1. **Transport Matrix (`stdio`, `StreamableHTTP`, `SSE`)**:
   - Local MCP servers connect via `StdioClientTransport` (spawning child processes cleanly without shell string injection).
   - Remote cloud MCP servers prefer `StreamableHTTPClientTransport` and gracefully fall back to `SSEClientTransport` using a fresh `Client` instance on negotiation failure.
2. **Dynamic Tool Discovery (`tools/list`) & Execution (`tools/call`)**:
   - Connected servers publish JSON Schema inputs via `client.listTools()`. Names are prefixed or mapped deterministically (`mcp__<serverId>__<toolName>`) to avoid cross-server collisions while honoring Gemini/Anthropic/OpenAI tool identifier rules (`[a-zA-Z0-9_-]{1,64}`).
3. **Provider-Specific Tool Calling & Streaming**:
   - **Gemini REST API (`streamGenerateContent?alt=sse`)**: Requires `tools: [{ functionDeclarations }]`. Models emit `part.functionCall` inside SSE frames; the engine invokes MCP `callTool()`, appends the `model` `functionCall` part plus `function` `functionResponse` (`{ output }`), and streams the follow-up pass. Unsupported JSON Schema keys (`additionalProperties`, `$schema`, `$id`, `default`, `title`, `pattern`, `minProperties`, `maxProperties`) must be stripped recursively (`sanitizeSchemaForGemini`).
   - **Anthropic Messages API**: Expects `tools: [{ name, description, input_schema }]`, streams `tool_use` blocks (`content_block_start` / `partial_json`), and accepts `role: 'user'` `tool_result` blocks.
   - **OpenAI / OpenRouter / Ollama**: Expect `type: 'function'`, stream `delta.tool_calls` (or Ollama `message.tool_calls`), and consume `role: 'tool'` responses matched by `tool_call_id`.
4. **Electron Process Lifecycle & MCP Security**:
   - Never call `exec()` or `spawn(..., { shell: true })` on unvalidated strings. Validate executable paths/allowlisted binaries (`node`, `npx.cmd`, `docker`, `uvx`, `%LOCALAPPDATA%\Roblox\mcp.bat` via `cmd.exe /c` solely for the verified Roblox script), enforce `windowsHide: true`, validate remote URLs against SSRF (blocking cloud metadata `169.254.169.254` and unpermitted private subnets while permitting explicit localhost dev bridges), close transports gracefully on disconnect, and run Windows process-tree cleanup (`taskkill /pid <PID> /T /F`) on `before-quit` to leave zero orphaned processes.
   - Enforce human-in-the-loop (HITL) risk tiers / tool permission gating so sensitive mutating tools respect Settings policies cleanly.

### 2.2 Game Dev & Workplace Ecosystem Connectors (Searches 4–7, 20, 24–25)
5. **Roblox Studio MCP**:
   - Official Roblox Studio integrates an embedded MCP bridge toggled inside **Studio → Assistant → Manage MCP Servers**, launching on Windows via `%LOCALAPPDATA%\Roblox\mcp.bat` (`cmd.exe /c ...`). Enables DataModel tree exploration, Luau `script_read`/`script_grep`/`multi_edit`, playtest debugging, and procedural asset tools.
   - Open-source Node fallback (`npx.cmd -y @el4cteo/rbx-studio-mcp` / Studio HTTP bridge) can also be configured cleanly via Custom MCP or preset override.
6. **Unity MCP**:
   - Connects Unity Editor scene hierarchies, C# script inspection/editing, Asset queries, and Unity Console logs via Unity Package Manager bridges (e.g. `CoplayDev/unity-mcp` via `uvx --from mcp-for-unity` or Node `npx.cmd` local relay inside `Library/PackageCache`). Runs externally if user has Unity MCP installed; KIMA adds zero Python files of its own.
7. **GitHub MCP**:
   - Supports remote Streamable HTTP (`https://api.githubcopilot.com/mcp/`) with bearer token / OAuth or local stdio Docker binary (`ghcr.io/github/github-mcp-server`).
8. **Notion, Canva, Slack & Google Workspace (Gmail, Calendar, Sheets, Drive)**:
   - Official remote endpoints include **Notion** (`https://mcp.notion.com/mcp`), **Canva** (`https://mcp.canva.com/mcp`), and **Slack** (`https://mcp.slack.com/mcp`), while Google Workspace services (**Gmail**, **Google Calendar**, **Google Sheets**, **Google Drive**) run via direct authenticated Google REST APIs.

### 2.3 Serverless Google OAuth 2.0 + PKCE + DPAPI Storage (Searches 8–10, 13–14)
9. **RFC 8252 Native App Flow**:
   - Uses system default browser (`shell.openExternal`) rather than an embedded `BrowserWindow`, spinning up an ephemeral Node `http` server bound strictly to `127.0.0.1:0` with cryptographic `state`, `code_verifier`, and SHA-256 `code_challenge` (`code_challenge_method=S256`).
10. **Token Exchange, Refresh & Profile Hydration**:
   - Exchanges `authorization_code` at `https://oauth2.googleapis.com/token` (passing `client_id` and optional `GOOGLE_CLIENT_SECRET` if configured, since Google's installed-app token endpoint may enforce `client_secret` even with PKCE), requesting `openid email profile` + `access_type=offline&prompt=consent`.
   - Fetches real profile fields (`sub`, `name`, `email`, `picture`) from `https://openidconnect.googleapis.com/v1/userinfo`.
11. **Windows DPAPI Encryption & Safe Beta Mode**:
   - Encrypts OAuth tokens using Electron `safeStorage` (`encryptStringAsync` / `encryptString` -> Windows DPAPI) in the Main process only; renderer receives only non-secret display metadata (`name`, `email`, `picture`, `authMode`).
   - When `GOOGLE_CLIENT_ID` is absent from `.env`, the Sign-In UI explains how to add it in `.env` (via `.env.example`) and offers an instant **Continue in Free Beta** local profile mode so first launch and testing are never blocked.

### 2.4 Free Beta Usage Metering, Projects, Settings & SVG Branding (Searches 15–19, 21, 26–30)
12. **Decoupled Token Metering (`usageTracker.ts`)**:
   - Records `prompt_tokens`, `completion_tokens`, `total_tokens`, `model_id`, `effort_level`, and `tier_id` (`free_beta`) per turn in SQLite `usage_logs`, extracting native `usageMetadata` (Gemini), `usage` (Anthropic/OpenAI), and `eval_count` (Ollama) with deterministic fallback estimation. Clean repository interface prepares KIMA for remote plan/quota sync without touching chat orchestration.
13. **Multi-Project Workspaces (`projects` table)**:
   - Moves project codebase indexing out of the sidebar footer into a dedicated **Projects** view (`projects` table storing name, description, `workspace_root`, custom system `instructions`, and indexing stats via `workspaceIndexer.ts`).
14. **Desktop Capabilities (`MediaDevices` & Dynamic `globalShortcut`)**:
   - Allows selecting preferred audio input (`navigator.mediaDevices.enumerateDevices()`) cleanly under `setPermissionRequestHandler` (`media` / `audioinput`), toggling chat visualization & file creation capabilities, and dynamically re-registering/customizing the global `Alt + Space` shortcut (`globalShortcut.unregister` -> `register`) plus System Tray close behavior.
15. **Local Brand SVG Assets (`src/assets/connectors/`)**:
   - Verified vector brand icons saved locally for Google, Google Drive, Roblox Studio, Unity, GitHub, Notion, Slack, Canva, Gmail, Google Calendar, and Google Sheets with clean accessible contrast.

---

## 3. Core Architecture Decisions Locked Before Implementation
1. **Strict Brand Isolation**: Use exclusively KIMA identity (`KIMA`, warm `#191918` / `#141413` / `#242422`, KIMA rose `kima-mascot.png`, KIMA Serif headings). Exclude `Explore`, `Your library`, `Index Workspace` sidebar footer, Email sign-in, Console API, Invoices, Upgrade CTA, and `Get API keys`.
2. **Auth State Flow**: First boot displays `WelcomeLaunch.tsx` (`KIMA for Windows` + `Get started`) → `SignInScreen.tsx` (`Sign In` + `Continue with Google` + concise KIMA privacy notice, plus unblocked Beta local entry when `GOOGLE_CLIENT_ID` is unconfigured) → Main Workspace with personalized greeting (`Good evening, <FirstName>`).
3. **Zero Python Policy**: All features run on Electron Main/Preload + Node.js (`@modelcontextprotocol/sdk`, `node:sqlite`, `cheerio`) + React/TypeScript/Tailwind + `kima-control.exe` (C#).

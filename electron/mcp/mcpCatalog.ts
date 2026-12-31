import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { McpCatalogItem, McpSkillItem } from './mcpTypes';

export function resolveRobloxStudioBatPath(): string | null {
  const localAppData = process.env.LOCALAPPDATA || '';
  if (!localAppData) return null;
  const candidate = path.join(localAppData, 'Roblox', 'mcp.bat');
  return fs.existsSync(candidate) ? candidate : null;
}

export function isProcessRunningWindows(exeNames: string[]): boolean {
  if (process.platform !== 'win32' || exeNames.length === 0) return false;
  try {
    const out = execFileSync('tasklist.exe', ['/FO', 'CSV', '/NH'], {
      encoding: 'utf-8',
      timeout: 2500,
      windowsHide: true,
    });
    const lower = out.toLowerCase();
    return exeNames.some((n) => lower.includes(`"${n.toLowerCase()}`));
  } catch {
    return false;
  }
}

export function inspectLocalBridgeReadiness(serverId: string): {
  ready: boolean;
  hint?: string;
} {
  if (serverId === 'roblox-studio') {
    const batPath = resolveRobloxStudioBatPath();
    const studioOpen = isProcessRunningWindows(['RobloxStudioBeta.exe']);
    if (!batPath) {
      return {
        ready: false,
        hint: 'Roblox Studio launcher was not found in LocalAppData\\Roblox\\mcp.bat.',
      };
    }
    if (!studioOpen) {
      return {
        ready: false,
        hint: 'Roblox Studio is not running yet.',
      };
    }
    return { ready: true };
  }

  if (serverId === 'unity') {
    const unityOpen = isProcessRunningWindows(['Unity.exe']);
    if (!unityOpen) {
      return {
        ready: false,
        hint: 'Unity Editor is not currently open.',
      };
    }
    return { ready: true };
  }

  if (serverId === 'playwright') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const pwCache = localAppData ? path.join(localAppData, 'ms-playwright') : '';
    if (!pwCache || !fs.existsSync(pwCache)) {
      return {
        ready: false,
        hint: 'Playwright browser runtime is not initialized locally yet.',
      };
    }
    return { ready: true };
  }

  return { ready: true };
}

export function buildMcpCatalog(): McpCatalogItem[] {
  const robloxBat = resolveRobloxStudioBatPath();

  return [
    // --- Google Workspace (Native PKCE OAuth: kima-519214) ---
    {
      id: 'google-docs',
      name: 'Google Docs',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Read, draft, and edit documents seamlessly.',
      category: 'google_workspace',
      iconId: 'google-docs',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to search and read Google Docs.',
    },
    {
      id: 'google-sheets',
      name: 'Google Sheets',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Read, write, and format spreadsheets with approval.',
      category: 'google_workspace',
      iconId: 'google-sheets',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to access Google Sheets.',
    },
    {
      id: 'google-slides',
      name: 'Google Slides',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Read, edit, and summarize presentations.',
      category: 'google_workspace',
      iconId: 'google-slides',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to access Google Slides decks.',
    },
    {
      id: 'google-drive',
      name: 'Google Drive',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Search, inspect metadata & extract files in Drive.',
      category: 'google_workspace',
      iconId: 'google-drive',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to connect Google Drive.',
    },
    {
      id: 'google-calendar',
      name: 'Google Calendar',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Check availability, schedule events, and RSVP.',
      category: 'google_workspace',
      iconId: 'google-calendar',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to connect Google Calendar.',
    },
    {
      id: 'gmail',
      name: 'Gmail',
      vendor: 'Google',
      connectorLabel: 'By Google Workspace',
      description: 'Search threads, read mail, create drafts & send email.',
      category: 'google_workspace',
      iconId: 'gmail',
      authKind: 'google_native',
      defaultTransport: 'native',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Sign in with Google to authorize Gmail access.',
    },

    // --- Build with Google (MCP Bridges) ---
    {
      id: 'chrome-devtools',
      name: 'Chrome DevTools',
      vendor: 'Google',
      connectorLabel: 'By Chrome Team',
      description: 'Reliable browser automation, debugging, and DOM checks.',
      category: 'build_with_google',
      iconId: 'chrome-devtools',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: 'npx.cmd',
      defaultArgs: ['-y', 'chrome-devtools-mcp@latest'],
      requiresSecret: false,
      setupHint: 'Launches Chrome DevTools bridge over Node.js without Python.',
      setupSteps: [
        'Ensure Google Chrome and Node.js are installed on Windows.',
        'Click Retry Connection to initialize the local DevTools bridge.',
      ],
    },
    {
      id: 'firebase',
      name: 'Firebase',
      vendor: 'Google',
      connectorLabel: 'By Firebase',
      description: 'Prototype, build & run modern full-stack Firebase apps.',
      category: 'build_with_google',
      iconId: 'firebase',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: 'npx.cmd',
      defaultArgs: ['-y', 'firebase-tools@latest', 'mcp'],
      requiresSecret: false,
      setupHint: 'Uses your local Firebase CLI tools inside TypeScript/Node.',
      setupSteps: [
        'Run `npx firebase login` or configure `FIREBASE_TOKEN` in .env.',
        'Click Retry Connection below.',
      ],
    },

    // --- Design & Collaboration ---
    {
      id: 'figma',
      name: 'Figma',
      vendor: 'Figma',
      connectorLabel: 'By Figma',
      description: 'Turn Figma frames into production code and inspect tokens.',
      category: 'design',
      iconId: 'figma',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.figma.com/mcp',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Figma Personal Access Token',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Authorize Figma via OAuth or paste a Figma Personal Access Token.',
    },
    {
      id: 'notion',
      name: 'Notion',
      vendor: 'Notion',
      connectorLabel: 'By Notion',
      description: 'Search workspace pages, wikis, specs & databases.',
      category: 'design',
      iconId: 'notion',
      authKind: 'oauth',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.notion.com/mcp',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Authorize your Notion Workspace in the browser.',
    },
    {
      id: 'linear',
      name: 'Linear',
      vendor: 'Linear',
      connectorLabel: 'By Linear',
      description: 'Create and triage Linear issues, sprints & engineering roadmaps.',
      category: 'design',
      iconId: 'linear',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.linear.app/mcp',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Linear Personal API Key',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Authorize Linear via OAuth or paste a Linear API key.',
    },
    {
      id: 'canva',
      name: 'Canva',
      vendor: 'Canva',
      connectorLabel: 'By Canva',
      description: 'Create, edit, resize & export brand-checked Canva designs.',
      category: 'design',
      iconId: 'canva',
      authKind: 'oauth',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.canva.com/mcp',
      supportsOAuth: true,
      requiresSecret: false,
      setupHint: 'Authorize your Canva account in the browser.',
    },
    {
      id: 'slack',
      name: 'Slack',
      vendor: 'Slack',
      connectorLabel: 'By Slack',
      description: 'Search channel discussions, summarize threads & read Canvases.',
      category: 'design',
      iconId: 'slack',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.slack.com/mcp',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Slack User or Workspace Token',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Sign in with Slack in your browser or provide a workspace token.',
    },

    // --- Cloud, Dev & 3D Tools ---
    {
      id: 'github',
      name: 'GitHub',
      vendor: 'GitHub',
      connectorLabel: 'By GitHub',
      description: 'Inspect repositories, branches, pull requests & workflows.',
      category: 'cloud_dev',
      iconId: 'github',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://api.githubcopilot.com/mcp/',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'GitHub Personal Access Token (PAT)',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Connect via browser sign-in or paste a GitHub Personal Access Token.',
    },
    {
      id: 'supabase',
      name: 'Supabase',
      vendor: 'Supabase',
      connectorLabel: 'By Supabase',
      description: 'Manage databases, inspect schemas, RLS policies & edge logs.',
      category: 'cloud_dev',
      iconId: 'supabase',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.supabase.com/mcp',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Supabase Personal Access Token',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Sign in with Supabase OAuth or paste a Supabase token.',
    },
    {
      id: 'vercel',
      name: 'Vercel',
      vendor: 'Vercel',
      connectorLabel: 'By Vercel',
      description: 'Check deployments, build logs, preview URLs & project state.',
      category: 'cloud_dev',
      iconId: 'vercel',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.vercel.com',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Vercel Access Token',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Authorize Vercel via browser OAuth or provide an access token.',
    },
    {
      id: 'sentry',
      name: 'Sentry',
      vendor: 'Sentry',
      connectorLabel: 'By Sentry',
      description: 'Inspect live crash traces, issue frequency & regressions.',
      category: 'cloud_dev',
      iconId: 'sentry',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.sentry.dev/mcp',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Sentry Auth Token',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Authorize Sentry via OAuth or paste a Sentry Auth Token.',
    },
    {
      id: 'context7',
      name: 'Context7',
      vendor: 'Context7',
      connectorLabel: 'By Upstash',
      description: 'Up-to-date framework & API documentation lookup.',
      category: 'cloud_dev',
      iconId: 'context7',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.context7.com/mcp',
      supportsOAuth: false,
      requiresSecret: false,
      setupHint: 'Connect directly to Context7 live documentation endpoint.',
    },
    {
      id: 'netlify',
      name: 'Netlify',
      vendor: 'Netlify',
      connectorLabel: 'By Netlify',
      description: 'Build, deploy, and manage Netlify projects and edge sites.',
      category: 'cloud_dev',
      iconId: 'netlify',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: 'npx.cmd',
      defaultArgs: ['-y', '@netlify/mcp'],
      requiresSecret: false,
      setupHint: 'Launches the official Netlify Node tool bridge locally.',
    },
    {
      id: 'datadog',
      name: 'Datadog',
      vendor: 'Datadog',
      connectorLabel: 'By Datadog',
      description: 'Use Datadog observability, logs & traces directly inside KIMA.',
      category: 'cloud_dev',
      iconId: 'datadog',
      authKind: 'oauth_or_token',
      defaultTransport: 'http',
      defaultUrl: 'https://mcp.datadoghq.com',
      supportsOAuth: true,
      requiresSecret: true,
      secretLabel: 'Datadog API / Application Key',
      secretHeaderOrEnvKey: 'Authorization',
      secretKind: 'bearer',
      setupHint: 'Authorize Datadog or configure a scoped token.',
    },
    {
      id: 'playwright',
      name: 'Playwright',
      vendor: 'Microsoft',
      connectorLabel: 'Local Bridge · By Microsoft',
      description: 'Automated local Chromium bridge for web navigation & checks.',
      category: 'cloud_dev',
      iconId: 'playwright',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: 'npx.cmd',
      defaultArgs: ['-y', '@playwright/mcp@latest'],
      requiresSecret: false,
      setupHint: 'Launches isolated Chromium automation and cleans processes on exit.',
      setupSteps: [
        'Ensure Node.js / npx and Playwright browsers are installed.',
        'Click Retry Connection below to launch the browser bridge.',
      ],
    },
    {
      id: 'roblox-studio',
      name: 'Roblox Studio',
      vendor: 'Roblox',
      connectorLabel: 'Local Bridge · By Roblox',
      description: 'Inspect Explorer hierarchy, edit Luau scripts & playtest.',
      category: 'games',
      iconId: 'roblox',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: robloxBat ? 'cmd.exe' : 'npx.cmd',
      defaultArgs: robloxBat
        ? ['/c', robloxBat]
        : ['-y', '@el4cteo/rbx-studio-mcp'],
      requiresSecret: false,
      setupHint: robloxBat
        ? 'Roblox Studio must be open with "Studio as MCP server" enabled.'
        : 'Open Roblox Studio and enable Assistant -> Studio as MCP server.',
      setupSteps: [
        'Launch Roblox Studio and open your place/project.',
        'Open Assistant -> Manage MCP Servers and enable Studio bridge.',
        'Click Retry Connection below.',
      ],
    },
    {
      id: 'unity',
      name: 'Unity',
      vendor: 'Unity Technologies',
      connectorLabel: 'Local Bridge · By Unity',
      description: 'Inspect Unity scene hierarchy, read C# scripts & monitor Console.',
      category: 'games',
      iconId: 'unity',
      authKind: 'local_bridge',
      defaultTransport: 'stdio',
      defaultCommand: 'uvx',
      defaultArgs: ['--from', 'mcp-for-unity'],
      requiresSecret: false,
      setupHint: 'Unity Editor must be running with the Unity bridge enabled.',
      setupSteps: [
        'Open your project in Unity Editor.',
        'Enable the Unity Editor bridge window inside your project.',
        'Click Retry Connection below.',
      ],
    },
  ];
}

export const BUILTIN_SKILLS: Array<Omit<McpSkillItem, 'enabled'>> = [
  {
    id: 'gemini-api',
    name: 'Gemini API',
    description: 'Build apps using Gemini streaming, multimodal video, and structured tool calls.',
    category: 'google',
    guidance:
      'Use official Gemini REST/TypeScript SDK patterns with streaming events, structured JSON schemas, and clean AbortController cancellation.',
  },
  {
    id: 'android-cli',
    name: 'Android CLI',
    description: 'Core tooling patterns for Android Gradle builds, ADB, and emulators.',
    category: 'google',
    guidance:
      'Prefer reproducible Gradle CLI commands, ADB verification checks, and clean Kotlin/Jetpack Compose modular structure.',
  },
  {
    id: 'science',
    name: 'Science',
    description: 'Quantitative modeling, structured verification & statistical rigor in TypeScript.',
    category: 'google',
    guidance:
      'Verify quantitative claims strictly from inspected datasets and cite computed units, bounds, and sample counts cleanly.',
  },
  {
    id: 'agent-sdk',
    name: 'Agent TypeScript SDK',
    description: 'Design autonomous multi-agent graphs and subagent tools in strict TypeScript.',
    category: 'google',
    guidance:
      'Use pure TypeScript and Node.js modules with typed tool schemas, bounded retry loops, and explicit safety approval gates (zero Python).',
  },
  {
    id: 'ui-design',
    name: 'UI & Architecture Design',
    description: 'Clean dark-surface UI tokens, accessible typography, and responsive layouts.',
    category: 'design',
    guidance:
      'Apply disciplined dark-surface hierarchy, crisp spacing rhythm, keyboard accessibility, and clean component boundaries.',
  },
  {
    id: 'code-audit',
    name: 'Code Audit & Security',
    description: 'Proactive detection of TypeScript bugs, IPC validation flaws & resource leaks.',
    category: 'coding',
    guidance:
      'Audit strictly for type safety, boundary validation, AbortController/process cleanup, and SQL parameterization.',
  },
  {
    id: 'roblox-luau',
    name: 'Roblox Luau Expert',
    description: 'Typed Luau (--!strict), DataStore retries & Studio Explorer patterns.',
    category: 'games',
    guidance:
      'Write strictly typed Luau (--!strict), validate all RemoteEvent inputs server-side, and decouple services cleanly.',
  },
  {
    id: 'unity-perf',
    name: 'Unity Performance & C#',
    description: 'Zero-allocation Update loops, URP batching & C# async patterns.',
    category: 'games',
    guidance:
      'Avoid per-frame heap allocations in Update/FixedUpdate, cache component references, and profile GC impact.',
  },
];

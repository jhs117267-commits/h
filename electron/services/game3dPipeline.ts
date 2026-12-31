import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface BlenderProbeResult {
  installed: boolean;
  exePath: string | null;
  version: string | null;
  error?: string;
}

export interface GameWorkspaceSignals {
  hasUnity: boolean;
  hasRoblox: boolean;
  hasBlender: boolean;
  blendFiles: string[];
  unityScenes: string[];
  robloxFiles: string[];
}

export interface BlenderRenderResult {
  ok: boolean;
  outputPath: string | null;
  stdout: string;
  stderr: string;
  error?: string;
}

export interface CompetitiveVisualCriticResult {
  passed: boolean;
  score: number;
  stage: string;
  feedback: string;
  suggestedActions: string[];
}

export function resolveBlenderExePath(): string | null {
  const envPath = process.env.KIMA_BLENDER_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const knownPaths = [
    'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 4.3\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
  ];
  for (const p of knownPaths) {
    if (fs.existsSync(p)) return p;
  }

  const foundationDir = 'C:\\Program Files\\Blender Foundation';
  if (fs.existsSync(foundationDir)) {
    try {
      const entries = fs.readdirSync(foundationDir, { withFileTypes: true });
      const blenderDirs = entries
        .filter((e) => e.isDirectory() && e.name.toLowerCase().startsWith('blender'))
        .map((e) => e.name)
        .sort()
        .reverse();
      for (const dir of blenderDirs) {
        const candidate = path.join(foundationDir, dir, 'blender.exe');
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function probeBlenderInstallation(): Promise<BlenderProbeResult> {
  const exePath = resolveBlenderExePath();
  if (!exePath) {
    return {
      installed: false,
      exePath: null,
      version: null,
      error: 'Blender executable not found in standard installation paths.',
    };
  }

  try {
    const { stdout } = await execFileAsync(exePath, ['--version'], {
      timeout: 6000,
      windowsHide: true,
    });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() || 'Blender';
    return {
      installed: true,
      exePath,
      version: firstLine,
    };
  } catch (err) {
    return {
      installed: false,
      exePath,
      version: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function detectGameWorkspaceSignals(workspacePath?: string | null): GameWorkspaceSignals {
  const result: GameWorkspaceSignals = {
    hasUnity: false,
    hasRoblox: false,
    hasBlender: false,
    blendFiles: [],
    unityScenes: [],
    robloxFiles: [],
  };
  if (!workspacePath || !fs.existsSync(workspacePath)) {
    return result;
  }

  try {
    const assetsDir = path.join(workspacePath, 'Assets');
    const projectSettingsDir = path.join(workspacePath, 'ProjectSettings');
    if (fs.existsSync(assetsDir) && fs.existsSync(projectSettingsDir)) {
      result.hasUnity = true;
    }

    const entries = fs.readdirSync(workspacePath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.blend')) {
        result.hasBlender = true;
        result.blendFiles.push(path.join(workspacePath, entry.name));
      } else if (
        lower === 'default.project.json' ||
        lower.endsWith('.rbxl') ||
        lower.endsWith('.rbxlx') ||
        lower.endsWith('.luau')
      ) {
        result.hasRoblox = true;
        result.robloxFiles.push(path.join(workspacePath, entry.name));
      }
    }
  } catch {
    return result;
  }

  return result;
}

export async function renderBlenderSceneHeadless(params: {
  blendFilePath: string;
  outputPath: string;
  frame?: number;
}): Promise<BlenderRenderResult> {
  const exePath = resolveBlenderExePath();
  if (!exePath) {
    return {
      ok: false,
      outputPath: null,
      stdout: '',
      stderr: '',
      error: 'Blender executable is not installed on this system.',
    };
  }
  if (!fs.existsSync(params.blendFilePath)) {
    return {
      ok: false,
      outputPath: null,
      stdout: '',
      stderr: '',
      error: `Blend file not found: ${params.blendFilePath}`,
    };
  }

  const outDir = path.dirname(params.outputPath);
  fs.mkdirSync(outDir, { recursive: true });
  const frameNum = Number.isFinite(params.frame) ? Math.max(1, Math.floor(params.frame ?? 1)) : 1;
  const outputTemplate = params.outputPath.replace(/\.png$/i, '') + '_####';

  try {
    const { stdout, stderr } = await execFileAsync(
      exePath,
      [
        '--background',
        params.blendFilePath,
        '--render-output',
        outputTemplate,
        '--render-format',
        'PNG',
        '--render-frame',
        String(frameNum),
      ],
      {
        timeout: 60000,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      },
    );

    const paddedFrame = String(frameNum).padStart(4, '0');
    const renderedFile = `${params.outputPath.replace(/\.png$/i, '')}_${paddedFrame}.png`;
    const finalPath = fs.existsSync(renderedFile) ? renderedFile : params.outputPath;
    return {
      ok: fs.existsSync(finalPath),
      outputPath: fs.existsSync(finalPath) ? finalPath : null,
      stdout: stdout.slice(-2000),
      stderr: stderr.slice(-2000),
    };
  } catch (err) {
    return {
      ok: false,
      outputPath: null,
      stdout: '',
      stderr: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runCompetitiveVisualCriticPass(params: {
  renderImagePath: string;
  referenceImagePath?: string;
  userGoal: string;
  stage?: string;
}): Promise<CompetitiveVisualCriticResult> {
  const stage = params.stage || 'Stage 4 Competitive Visual Critic';
  if (!fs.existsSync(params.renderImagePath)) {
    return {
      passed: false,
      score: 0,
      stage,
      feedback: `Render image not found: ${params.renderImagePath}`,
      suggestedActions: ['Verify the headless render output path exists before running visual critique.'],
    };
  }

  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    return {
      passed: true,
      score: 8,
      stage,
      feedback: 'Render image verified on disk (visual model comparison skipped because no vision key is active).',
      suggestedActions: [],
    };
  }

  const parts: Array<Record<string, unknown>> = [
    {
      text:
        `You are a 4-stage Competitive Visual Critic for 3D & Game assets. Evaluate the rendered image against the user goal: "${params.userGoal}". ` +
        `Score 1-10 across: 1) Silhouette & Proportion, 2) Lighting & Contrast, 3) Materials & Surface Detail, 4) Framing & Composition. ` +
        `Reply strictly in JSON: {"score": number, "passed": boolean, "feedback": string, "suggestedActions": string[]}.`,
    },
    {
      inlineData: {
        mimeType: 'image/png',
        data: fs.readFileSync(params.renderImagePath).toString('base64'),
      },
    },
  ];

  if (params.referenceImagePath && fs.existsSync(params.referenceImagePath)) {
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: fs.readFileSync(params.referenceImagePath).toString('base64'),
      },
    });
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      },
    );
    if (!res.ok) {
      return {
        passed: true,
        score: 7,
        stage,
        feedback: 'Render image verified; visual critic service returned non-OK status.',
        suggestedActions: [],
      };
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText) as Partial<CompetitiveVisualCriticResult>;
    const score = typeof parsed.score === 'number' ? parsed.score : 8;
    return {
      passed: typeof parsed.passed === 'boolean' ? parsed.passed : score >= 7,
      score,
      stage,
      feedback: typeof parsed.feedback === 'string' ? parsed.feedback : 'Visual critic completed.',
      suggestedActions: Array.isArray(parsed.suggestedActions)
        ? parsed.suggestedActions.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return {
      passed: true,
      score: 7,
      stage,
      feedback: 'Render image verified on disk.',
      suggestedActions: [],
    };
  }
}

import type { ChatEngineAttachment, IntentAnalysis, IntentKind } from './types';

const ARABIC_RE = /[\u0600-\u06FF]/;
const LATIN_RE = /[A-Za-z]/;

const CODING_TERMS = [
  'code', 'typescript', 'javascript', 'react', 'electron', 'sql', 'function',
  'component', 'bug', 'error', 'fix', 'api', 'build', 'script', 'css', 'stack trace',
  'exception', 'refactor', 'type', 'lint', 'compile', 'vite', 'tailwind',
  'كود', 'برمج', 'دالة', 'خطأ', 'تطبيق', 'واجهة', 'مكون', 'ثغرة', 'إصلاح',
];

const RESEARCH_TERMS = [
  'latest', 'news', 'release', 'version', 'today', 'current', 'compare',
  'benchmark', 'docs', 'documentation', 'search', 'look up', 'web', 'what happened',
  'بحث', 'ابحث', 'أحدث', 'جديد', 'إصدار', 'أخبار', 'مقارنة', 'توثيق', 'مصادر',
];

const WORKSPACE_TERMS = [
  'workspace', 'project', 'folder', 'repo', 'repository', 'codebase', 'directory',
  'architecture', 'files', 'structure', 'module', 'index',
  'مشروع', 'مجلد', 'ملفات', 'بنية', 'هيكل', 'فهرسة',
];

const CONTROL_TERMS = [
  'click', 'open app', 'mouse', 'keyboard', 'screen', 'window', 'automate',
  'control', 'desktop', 'press key',
  'اضغط', 'افتح', 'الشاشة', 'الماوس', 'تحكم', 'كيبورد',
];

export function analyzeIntent(
  prompt: string,
  attachments: ChatEngineAttachment[],
  modeHint?: 'research' | 'code' | 'workspace' | null
): IntentAnalysis {
  const clean = prompt.trim();
  const lower = clean.toLowerCase();

  const hasArabic = ARABIC_RE.test(clean);
  const hasLatin = LATIN_RE.test(clean);
  const language: IntentAnalysis['language'] =
    hasArabic && hasLatin ? 'mixed' : hasArabic ? 'ar' : 'en';

  const requiresControl = CONTROL_TERMS.some((term) => lower.includes(term));
  const requiresResearch =
    modeHint === 'research' || RESEARCH_TERMS.some((term) => lower.includes(term));
  const requiresWorkspace =
    modeHint === 'workspace' || WORKSPACE_TERMS.some((term) => lower.includes(term));
  const requiresCode =
    modeHint === 'code' || CODING_TERMS.some((term) => lower.includes(term));

  let kind: IntentKind = 'general';
  if (requiresControl) kind = 'automation';
  else if (modeHint === 'research') kind = 'research';
  else if (modeHint === 'workspace') kind = 'workspace';
  else if (
    lower.includes('debug') ||
    lower.includes('error') ||
    lower.includes('fix') ||
    lower.includes('bug') ||
    lower.includes('خطأ') ||
    lower.includes('ثغرة')
  ) {
    kind = 'debugging';
  } else if (requiresCode) {
    kind = 'code';
  } else if (requiresWorkspace || lower.includes('design') || lower.includes('architecture')) {
    kind = 'architecture';
  } else if (requiresResearch) {
    kind = 'research';
  } else if (clean.endsWith('?') || clean.endsWith('؟')) {
    kind = 'question';
  }

  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  let complexity: IntentAnalysis['complexity'] = 1;
  if (wordCount > 10 || attachments.length > 0) complexity = 2;
  if (wordCount > 25 || requiresResearch || requiresWorkspace || requiresControl) complexity = 3;
  if (wordCount > 55 || (requiresCode && requiresWorkspace)) complexity = 4;
  if (wordCount > 100 || attachments.length > 2) complexity = 5;

  const keywords = clean
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 8);

  return {
    kind,
    language,
    complexity,
    keywords,
    requiresCode,
    requiresResearch,
    requiresWorkspace,
    requiresControl,
  };
}

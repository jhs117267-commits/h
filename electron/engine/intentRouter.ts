import type {
  ChatEngineAttachment,
  ClarificationCardData,
  ClarificationQuestion,
  EffortLevel,
  IntentAnalysis,
  AutonomyLevel,
} from './types';

export type CognitiveRouteKind = 'direct' | 'clarify_first' | 'deep_plan';

export interface RouteDecision {
  route: CognitiveRouteKind;
  reason: string;
  clarificationCard?: ClarificationCardData;
}

const BIG_BUILD_RE =
  /\b(?:build|create|develop|design|scaffold|architect|generate|make\s+me)\b.*?\b(?:website|web\s*app|store|ecommerce|dashboard|app|platform|application|portal|api|server|backend|game|system)\b|ابني|اصنع|صمم|سوّي|سوي|انشئ|أنشئ.*?(?:موقع|متجر|تطبيق|منصة|داشبورد|نظام|سيرفر)/i;

const DIRECT_SIMPLE_RE =
  /^(?:what|who|when|where|why|how|explain|summarize|translate|fix\s+line|run\s+|list\s+|show\s+|move\s+|copy\s+|rename\s+|delete\s+|check\s+git|status|اشرح|لخص|ترجم|شغل|انقل|احذف|اعرض)\b/i;

function buildClarificationQuestions(
  prompt: string,
  intent: IntentAnalysis
): ClarificationQuestion[] {
  const isArabic = intent.language === 'ar' || intent.language === 'mixed';
  const lower = prompt.toLowerCase();
  const questions: ClarificationQuestion[] = [];

  const mentionsStack =
    /\b(?:react|next\.?js|vite|vue|svelte|html|node|express|typescript|tailwind|sqlite|postgres)\b/i.test(
      prompt
    );
  if (!mentionsStack) {
    questions.push({
      id: 'stack',
      prompt: isArabic
        ? 'ما التقنية أو الإطار المفضل لبناء المشروع؟'
        : 'Which architecture stack should KIMA build with?',
      options: [
        {
          id: 'react_vite_tw',
          label: 'React + Vite + Tailwind + Node/SQLite',
          description: isArabic ? 'سريع ومنظم ومناسب للتطبيقات الكاملة' : 'Fast full-stack local workspace',
          recommended: true,
        },
        {
          id: 'next_ts',
          label: 'Next.js (TypeScript) + Tailwind',
          description: isArabic ? 'مناسب للمواقع المتكاملة وصفحات الهبوط' : 'Full SSR web app & API routes',
        },
        {
          id: 'html_vanilla',
          label: 'Single-File HTML / Canvas Preview',
          description: isArabic ? 'معاينة فورية سريعة بدون تبعيات' : 'Zero-dependency instant browser preview',
        },
      ],
    });
  }

  const mentionsUiLang =
    /\b(?:arabic|english|bilingual|rtl|ltr|عربي|عربية|انجليزي|إنجليزي|ثنائي اللغة)\b/i.test(
      prompt
    );
  if (!mentionsUiLang && (BIG_BUILD_RE.test(prompt) || lower.includes('site'))) {
    questions.push({
      id: 'ui_lang',
      prompt: isArabic ? 'ما لغة الواجهة المطلوبة؟' : 'Which UI language should the deliverable use?',
      options: [
        {
          id: 'bilingual',
          label: isArabic ? 'ثنائية اللغة (العربية + الإنجليزية)' : 'Bilingual (Arabic & English)',
          recommended: true,
        },
        {
          id: 'arabic_rtl',
          label: isArabic ? 'العربية فقط (RTL)' : 'Arabic only (RTL)',
        },
        {
          id: 'english_ltr',
          label: isArabic ? 'الإنجليزية فقط (LTR)' : 'English only (LTR)',
        },
      ],
    });
  }

  const mentionsOutput =
    /\b(?:chat|browser|file|doc|slides|excel|word|html|live|test)\b|ملف|مستند|عرض|متصفح/i.test(
      prompt
    );
  if (!mentionsOutput) {
    questions.push({
      id: 'deliverable',
      prompt: isArabic
        ? 'كيف تفضل تسليم المخرج النهائي واختباره؟'
        : 'How should the final output be delivered and verified?',
      options: [
        {
          id: 'build_and_browser',
          label: isArabic
            ? 'تشغيل فعلي + اختبار ذاتي بالمتصفح المدمج'
            : 'Live localhost server + Browser E2E check',
          recommended: true,
        },
        {
          id: 'files_and_diff',
          label: isArabic
            ? 'حفظ الملفات مع بطاقة الفروقات البرمجية فقط'
            : 'Write project files + Review Changes diff',
        },
      ],
    });
  }

  if (questions.length === 0) {
    questions.push({
      id: 'scope',
      prompt: isArabic
        ? 'ما أولوية التنفيذ في هذه المهمة؟'
        : 'What should KIMA prioritize first in this build?',
      options: [
        {
          id: 'complete_e2e',
          label: isArabic
            ? 'بناء متكامل مع فحص الأخطاء والتحقق'
            : 'Complete end-to-end build with self-verification',
          recommended: true,
        },
        {
          id: 'prototype_fast',
          label: isArabic ? 'نموذج أولي سريع للمراجعة' : 'Fast interactive prototype for review',
        },
      ],
    });
  }

  return questions.slice(0, 3);
}

/**
 * Classifies each prompt into direct execution, clarify-first gate, or deep plan/execute/verify.
 */
export function routeUserIntent(params: {
  prompt: string;
  intent: IntentAnalysis;
  effortLevel: EffortLevel;
  autonomyLevel?: AutonomyLevel;
  interviewFirst?: boolean;
  clarificationAnswers?: Record<string, string>;
  attachments: ChatEngineAttachment[];
}): RouteDecision {
  const clean = params.prompt.trim();
  const hasAnswers =
    Boolean(params.clarificationAnswers) &&
    Object.keys(params.clarificationAnswers || {}).length > 0;

  if (hasAnswers) {
    return {
      route: params.effortLevel === 'low' ? 'direct' : 'deep_plan',
      reason: 'User submitted clarification answers; proceeding with verified plan.',
    };
  }

  if (params.interviewFirst) {
    return {
      route: 'clarify_first',
      reason: 'Interview Me First mode enabled by user.',
      clarificationCard: {
        cardId: `clar-${Date.now().toString(36)}`,
        title:
          params.intent.language === 'ar'
            ? 'أسئلة سريعة قبل التنفيذ'
            : 'Quick clarifications before building',
        questions: buildClarificationQuestions(clean, params.intent),
      },
    };
  }

  if (
    params.effortLevel === 'low' ||
    (DIRECT_SIMPLE_RE.test(clean) && clean.split(/\s+/).length <= 18 && !BIG_BUILD_RE.test(clean))
  ) {
    return {
      route: 'direct',
      reason: 'Clear direct command or focused question; executing immediately.',
    };
  }

  const isBypass = params.autonomyLevel === 'bypass';
  const wordCount = clean.split(/\s+/).length;
  const isAmbiguousBuild =
    !isBypass &&
    BIG_BUILD_RE.test(clean) &&
    wordCount < 28 &&
    params.attachments.length === 0;

  if (isAmbiguousBuild) {
    const questions = buildClarificationQuestions(clean, params.intent);
    if (questions.length >= 2) {
      return {
        route: 'clarify_first',
        reason: 'Large build request missing core stack/language specs; requesting quick choices.',
        clarificationCard: {
          cardId: `clar-${Date.now().toString(36)}`,
          title:
            params.intent.language === 'ar'
              ? 'تحديد المواصفات قبل البدء'
              : 'Align key specs before implementation',
          questions,
        },
      };
    }
  }

  if (
    params.intent.complexity >= 2 ||
    params.intent.requiresCode ||
    params.intent.requiresWorkspace ||
    BIG_BUILD_RE.test(clean)
  ) {
    return {
      route: 'deep_plan',
      reason: 'Multi-step request routed to Plan, Execute, and Verify pipeline.',
    };
  }

  return {
    route: 'direct',
    reason: 'Direct response route.',
  };
}

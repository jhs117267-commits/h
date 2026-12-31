import React from 'react';
import { Plug } from 'lucide-react';
import agentSdkIcon from '../assets/connectors/agent-sdk.svg';
import androidIcon from '../assets/connectors/android.svg';
import canvaIcon from '../assets/connectors/canva.svg';
import chromeDevtoolsIcon from '../assets/connectors/chrome-devtools.svg';
import codeAuditIcon from '../assets/connectors/code-audit.svg';
import context7Icon from '../assets/connectors/context7.svg';
import datadogIcon from '../assets/connectors/datadog.svg';
import figmaIcon from '../assets/connectors/figma.svg';
import firebaseIcon from '../assets/connectors/firebase.svg';
import geminiApiIcon from '../assets/connectors/gemini-api.svg';
import githubIcon from '../assets/connectors/github.svg';
import gmailIcon from '../assets/connectors/gmail.svg';
import googleCalendarIcon from '../assets/connectors/google-calendar.svg';
import googleDocsIcon from '../assets/connectors/google-docs.svg';
import googleDriveIcon from '../assets/connectors/google-drive.svg';
import googleSheetsIcon from '../assets/connectors/google-sheets.svg';
import googleSlidesIcon from '../assets/connectors/google-slides.svg';
import googleIcon from '../assets/connectors/google.svg';
import linearIcon from '../assets/connectors/linear.svg';
import netlifyIcon from '../assets/connectors/netlify.svg';
import notionIcon from '../assets/connectors/notion.svg';
import playwrightIcon from '../assets/connectors/playwright.svg';
import robloxIcon from '../assets/connectors/roblox.svg';
import robloxLuauIcon from '../assets/connectors/roblox-luau.svg';
import scienceIcon from '../assets/connectors/science.svg';
import sentryIcon from '../assets/connectors/sentry.svg';
import slackIcon from '../assets/connectors/slack.svg';
import supabaseIcon from '../assets/connectors/supabase.svg';
import uiDesignIcon from '../assets/connectors/ui-design.svg';
import unityIcon from '../assets/connectors/unity.svg';
import vercelIcon from '../assets/connectors/vercel.svg';

const ICON_MAP: Record<string, string> = {
  google: googleIcon,
  roblox: robloxIcon,
  'roblox-luau': robloxLuauIcon,
  'code-audit': codeAuditIcon,
  'ui-design': uiDesignIcon,
  unity: unityIcon,
  github: githubIcon,
  gmail: gmailIcon,
  'google-docs': googleDocsIcon,
  'google-calendar': googleCalendarIcon,
  'google-sheets': googleSheetsIcon,
  'google-slides': googleSlidesIcon,
  'google-drive': googleDriveIcon,
  'gemini-api': geminiApiIcon,
  'chrome-devtools': chromeDevtoolsIcon,
  android: androidIcon,
  firebase: firebaseIcon,
  science: scienceIcon,
  'agent-sdk': agentSdkIcon,
  notion: notionIcon,
  slack: slackIcon,
  canva: canvaIcon,
  figma: figmaIcon,
  supabase: supabaseIcon,
  vercel: vercelIcon,
  linear: linearIcon,
  sentry: sentryIcon,
  context7: context7Icon,
  netlify: netlifyIcon,
  datadog: datadogIcon,
  playwright: playwrightIcon,
};

interface ConnectorIconProps {
  iconId: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}

export const ConnectorIcon: React.FC<ConnectorIconProps> = ({
  iconId,
  alt,
  size = 'md',
}) => {
  const iconSrc = ICON_MAP[iconId];
  const boxClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-xl'
        : 'w-9 h-9 rounded-xl';
  const imgClass =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';

  if (!iconSrc) {
    return (
      <div
        className={`${boxClass} bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0`}
      >
        <Plug className={`${imgClass} text-[#D4D4CE]`} />
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden`}
    >
      <img
        src={iconSrc}
        alt={alt}
        draggable={false}
        className={`${imgClass} object-contain select-none`}
      />
    </div>
  );
};

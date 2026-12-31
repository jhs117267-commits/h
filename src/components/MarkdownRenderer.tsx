import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  Copy,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitPullRequest,
  Image,
  Play,
} from 'lucide-react';
import { splitMarkdownForStreaming } from '../services/thinking/markdownFormatter';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
  variant?: 'answer' | 'thinking';
  onTimestampClick?: (seconds: number) => void;
  onOpenFilePath?: (filePath: string) => void;
}

const FILE_EXT_ICON_RE = /\.(?:html?|svg|md|markdown|csv|tsx?|jsx?|css|scss|json|yml|yaml|sql|sh|ps1)$/i;

function renderFileExtIcon(filePath: string): React.ReactNode {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.svg')) return <Image className="w-3 h-3 text-[#F5F5F4] shrink-0" />;
  if (lower.endsWith('.csv')) return <FileSpreadsheet className="w-3 h-3 text-[#F5F5F4] shrink-0" />;
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return <FileText className="w-3 h-3 text-[#F5F5F4] shrink-0" />;
  }
  return <FileCode2 className="w-3 h-3 text-[#F5F5F4] shrink-0" />;
}

const GitHubPrLink: React.FC<{ href: string; children: React.ReactNode }> = ({
  href,
  children,
}) => {
  const [hovered, setHovered] = useState(false);
  const match = href.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/i);
  if (!match) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="text-[#F5F5F4] underline decoration-white/35 hover:decoration-white break-all"
      >
        {children}
      </a>
    );
  }
  const repo = match[1];
  const prNum = match[2];
  return (
    <span
      className="relative inline-block"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[#F5F5F4] text-[12.5px] font-mono no-underline"
      >
        <GitPullRequest className="w-3 h-3 text-[#A8A29E]" />
        <span>{children}</span>
      </a>
      {hovered && (
        <span
          role="tooltip"
          data-testid="github-pr-hover-card"
          className="absolute left-0 bottom-full mb-1.5 w-[260px] rounded-xl bg-[#222220] border border-white/[0.12] p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.68)] z-50 block text-left"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-mono text-[#A8A29E]">
            <GitPullRequest className="w-3 h-3 text-[#F5F5F4]" />
            <span className="truncate">{repo}</span>
          </span>
          <span className="block text-[12.5px] font-medium text-[#F5F5F4] mt-1">
            Pull Request #{prNum}
          </span>
          <span className="block text-[11px] text-[#A8A29E] mt-0.5 truncate">
            {href}
          </span>
        </span>
      )}
    </span>
  );
};

function parseTimeLabelToSec(label: string): number {
  const parts = label.split(':').map(Number);
  if (parts.length === 2) return (parts[0] || 0) * 60 + (parts[1] || 0);
  if (parts.length === 3) {
    return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
  }
  return 0;
}

function linkifyVideoTimestamps(markdownChunk: string): string {
  // Only convert standalone MM:SS or H:MM:SS tokens outside fenced code blocks & markdown links
  if (markdownChunk.startsWith('```')) return markdownChunk;
  return markdownChunk
    .split(/(`[^`]+`|\[[^\]]+\]\([^)]+\))/g)
    .map((segment) => {
      if (segment.startsWith('`') || segment.startsWith('[')) return segment;
      return segment.replace(
        /(?<![:\d/])\b(\d{1,2}:\d{2}(?::\d{2})?)\b(?![:\d])/g,
        (_m, ts: string) => `[${ts}](#kima-ts-${parseTimeLabelToSec(ts)})`
      );
    })
    .join('');
}

const CODE_KEYWORD_RE =
  /^(?:import|export|from|default|const|let|var|function|return|async|await|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|new|class|interface|type|extends|implements|public|private|protected|readonly|static|true|false|null|undefined|void|typeof|keyof|as|in|of|def|self|None|True|False|local|then|end|elseif|using|namespace|struct|enum)$/;

function renderSafeCodeTokens(code: string, language: string): React.ReactNode {
  if (!language) return code;
  const tokenRe =
    /(\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(code)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(code.slice(lastIndex, match.index));
    }
    const tok = match[0];
    let cls = '';
    if (
      tok.startsWith('//') ||
      tok.startsWith('/*') ||
      tok.startsWith('#') ||
      tok.startsWith('--')
    ) {
      cls = 'text-[#7A7A73] italic';
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      cls = 'text-[#D6D3D1]';
    } else if (/^\d/.test(tok)) {
      cls = 'text-[#E7E5E4]';
    } else if (CODE_KEYWORD_RE.test(tok)) {
      cls = 'text-[#F5F5F4] font-semibold';
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      cls = 'text-[#D4D4CE]';
    }

    if (cls) {
      nodes.push(
        <span key={keyIdx++} className={cls}>
          {tok}
        </span>
      );
    } else {
      nodes.push(tok);
    }
    lastIndex = match.index + tok.length;
  }
  if (lastIndex < code.length) {
    nodes.push(code.slice(lastIndex));
  }
  return nodes;
}

const CodeBlock: React.FC<{
  language: string;
  code: string;
}> = React.memo(({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const lineCount = useMemo(() => {
    if (!code) return 1;
    return code.split('\n').length;
  }, [code]);

  const highlightedNodes = useMemo(
    () => renderSafeCodeTokens(code, language.toLowerCase()),
    [language, code]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-white/[0.09] bg-[#141413]">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-[#1D1D1B] border-b border-white/[0.06] text-[11.5px] text-[#9B9B96]">
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy code"
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-white/[0.07] text-[#C8C8C2] hover:text-white transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#F5F5F4]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="flex overflow-x-auto">
        <div
          aria-hidden="true"
          className="shrink-0 py-3.5 pl-3.5 pr-3 text-right select-none text-[#5F5F58] text-[13px] font-mono leading-[1.55] border-r border-white/[0.06] tabular-nums"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <pre className="flex-1 min-w-0 py-3.5 pl-3.5 pr-4 text-[13px] font-mono leading-[1.55] m-0 bg-transparent text-[#E6E6E1]">
          <code>{highlightedNodes}</code>
        </pre>
      </div>
    </div>
  );
});

const MarkdownChunk: React.FC<{
  chunk: string;
  variant: 'answer' | 'thinking';
  onTimestampClick?: (seconds: number) => void;
  onOpenFilePath?: (filePath: string) => void;
}> = React.memo(({ chunk, variant, onTimestampClick, onOpenFilePath }) => {
  const isThinking = variant === 'thinking';
  const preparedChunk = useMemo(
    () => (onTimestampClick ? linkifyVideoTimestamps(chunk) : chunk),
    [chunk, onTimestampClick]
  );

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p({ children }) {
          return (
            <p
              dir="auto"
              className={
                isThinking
                  ? 'mb-2 last:mb-0 leading-[1.62] text-[#AEAEA8] break-words'
                  : 'mb-3 last:mb-0 leading-[1.68] break-words'
              }
            >
              {children}
            </p>
          );
        },
        strong({ children }) {
          return (
            <strong
              className={
                isThinking
                  ? 'font-semibold text-[#D6D6D0]'
                  : 'font-semibold text-[#F5F5F4]'
              }
            >
              {children}
            </strong>
          );
        },
        h1({ children }) {
          return (
            <h1
              dir="auto"
              className={
                isThinking
                  ? 'text-[13.5px] font-semibold text-[#D6D6D0] mt-2.5 mb-1'
                  : 'text-[19px] font-semibold text-[#F5F5F4] mt-4 mb-2'
              }
            >
              {children}
            </h1>
          );
        },
        h2({ children }) {
          return (
            <h2
              dir="auto"
              className={
                isThinking
                  ? 'text-[13px] font-semibold text-[#D6D6D0] mt-2 mb-1'
                  : 'text-[16.5px] font-semibold text-[#F5F5F4] mt-3.5 mb-2'
              }
            >
              {children}
            </h2>
          );
        },
        h3({ children }) {
          const textVal = String(children || '');
          if (/NEEDS YOUR ATTENTION/i.test(textVal)) {
            return (
              <div
                dir="auto"
                className="mt-4 mb-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/30 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-amber-200"
              >
                {children}
              </div>
            );
          }
          return (
            <h3
              dir="auto"
              className={
                isThinking
                  ? 'text-[13px] font-semibold text-[#D6D6D0] mt-2 mb-1'
                  : 'text-[15px] font-semibold text-[#F5F5F4] mt-3 mb-1.5'
              }
            >
              {children}
            </h3>
          );
        },
        input({ type, checked }) {
          if (type === 'checkbox') {
            return (
              <input
                type="checkbox"
                defaultChecked={Boolean(checked)}
                onClick={(e) => e.stopPropagation()}
                className="mr-2 align-middle rounded border-white/25 bg-[#191918] accent-[#F5F5F4] cursor-pointer"
              />
            );
          }
          return null;
        },
        ul({ children }) {
          return (
            <ul
              dir="auto"
              className={
                isThinking
                  ? 'list-disc ps-4 mb-2 space-y-1 text-[#AEAEA8]'
                  : 'list-disc ps-5 mb-3 space-y-1 text-[#E6E6E1]'
              }
            >
              {children}
            </ul>
          );
        },
        ol({ children }) {
          return (
            <ol
              dir="auto"
              className={
                isThinking
                  ? 'list-decimal ps-4 mb-2 space-y-1 text-[#AEAEA8]'
                  : 'list-decimal ps-5 mb-3 space-y-1 text-[#E6E6E1]'
              }
            >
              {children}
            </ol>
          );
        },
        li({ children }) {
          return <li dir="auto">{children}</li>;
        },
        blockquote({ children }) {
          return (
            <blockquote
              dir="auto"
              className="border-s-2 border-white/[0.18] ps-3.5 my-3 text-[#B8B8B2]"
            >
              {children}
            </blockquote>
          );
        },
        a({ href, children }) {
          if (href?.startsWith('#kima-ts-') && onTimestampClick) {
            const secs = Number(href.replace('#kima-ts-', '')) || 0;
            return (
              <button
                type="button"
                data-video-timestamp={secs}
                onClick={() => onTimestampClick(secs)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-[#F5F5F4] text-[12px] font-mono align-baseline cursor-pointer transition-colors"
              >
                <Play className="w-2.5 h-2.5 fill-current" />
                <span>{children}</span>
              </button>
            );
          }
          if (href && /^https?:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/i.test(href)) {
            return <GitHubPrLink href={href}>{children}</GitHubPrLink>;
          }
          return (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-[#F5F5F4] underline decoration-white/35 hover:decoration-white break-all"
            >
              {children}
            </a>
          );
        },
        table({ children }) {
          return (
            <div className="my-3 overflow-x-auto max-w-full rounded-lg border border-white/[0.08]">
              <table className="w-full text-[13px] text-left border-collapse">
                {children}
              </table>
            </div>
          );
        },
        th({ children }) {
          return (
            <th className="bg-white/[0.05] px-3 py-2 font-medium text-[#F5F5F4] border-b border-white/[0.08]">
              {children}
            </th>
          );
        },
        td({ children }) {
          return (
            <td className="px-3 py-2 border-b border-white/[0.05] text-[#D8D8D2]">
              {children}
            </td>
          );
        },
        code({ className, children, ...props }) {
          const match = /language-([\w-]+)/.exec(className || '');
          const text = String(children).replace(/\n$/, '');
          const isBlock = Boolean(match) || text.includes('\n');
          if (isBlock) {
            return <CodeBlock language={match?.[1] ?? 'text'} code={text} />;
          }
          if (
            onOpenFilePath &&
            !isThinking &&
            text.length <= 140 &&
            !text.includes(' ') &&
            FILE_EXT_ICON_RE.test(text)
          ) {
            return (
              <button
                type="button"
                data-testid="interactive-file-link"
                onClick={() => onOpenFilePath(text)}
                className="inline-flex items-center gap-1 px-1.5 py-[1px] mx-0.5 rounded-md bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] text-[#F5F5F4] text-[12.5px] font-mono align-baseline cursor-pointer transition-colors"
              >
                {renderFileExtIcon(text)}
                <span>{text}</span>
              </button>
            );
          }
          return (
            <code
              className={
                isThinking
                  ? 'px-1 py-0.5 rounded bg-white/[0.06] text-[#D6D6D0] text-[12px] font-mono break-all'
                  : 'px-1 py-[1px] rounded bg-white/[0.08] text-[#F5F5F4] text-[13px] font-mono break-all'
              }
              {...props}
            >
              {children}
            </code>
          );
        },
      }}
    >
      {preparedChunk}
    </ReactMarkdown>
  );
});

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  isStreaming = false,
  variant = 'answer',
  onTimestampClick,
  onOpenFilePath,
}) => {
  const { settledBlocks, frontierBlock } = useMemo(
    () => splitMarkdownForStreaming(content, isStreaming),
    [content, isStreaming]
  );

  return (
    <div
      className={
        variant === 'thinking'
          ? 'text-[13px] text-[#AEAEA8] break-words [overflow-wrap:anywhere] min-w-0 max-w-full overflow-x-hidden'
          : 'text-[15px] text-[#E6E6E1] break-words [overflow-wrap:anywhere] min-w-0 max-w-full overflow-x-hidden'
      }
    >
      {settledBlocks.map((block, idx) => (
        <MarkdownChunk
          key={`b-${idx}`}
          chunk={block}
          variant={variant}
          onTimestampClick={onTimestampClick}
          onOpenFilePath={onOpenFilePath}
        />
      ))}
      {frontierBlock && (
        <MarkdownChunk
          chunk={frontierBlock}
          variant={variant}
          onTimestampClick={onTimestampClick}
          onOpenFilePath={onOpenFilePath}
        />
      )}
    </div>
  );
};

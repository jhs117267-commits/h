import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface FilePreviewModalProps {
  isOpen: boolean;
  filePath: string;
  content: string;
  extension: string;
  onClose: () => void;
}

function parseCsvRows(raw: string): string[][] {
  return raw
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 120)
    .map((line) => {
      const cells: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          cells.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  isOpen,
  filePath,
  content,
  extension,
  onClose,
}) => {
  const ext = (extension || (filePath.includes('.') ? `.${filePath.split('.').pop()}` : '')).toLowerCase();
  const supportsRichPreview = ['.html', '.htm', '.svg', '.csv', '.md', '.markdown'].includes(ext);
  const [mode, setMode] = useState<'preview' | 'raw'>(supportsRichPreview ? 'preview' : 'raw');
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => (content || '').split(/\r?\n/), [content]);
  const csvRows = useMemo(() => (ext === '.csv' ? parseCsvRows(content) : []), [ext, content]);
  const svgDataUri = useMemo(() => {
    if (ext !== '.svg') return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content || '')}`;
  }, [ext, content]);

  if (!isOpen) return null;

  const fileName = filePath.split(/[/\\]/).pop() || filePath;
  const icon =
    ext === '.svg' ? (
      <Image className="w-4 h-4 text-[#F5F5F4]" />
    ) : ext === '.csv' ? (
      <FileSpreadsheet className="w-4 h-4 text-[#F5F5F4]" />
    ) : ext === '.md' || ext === '.markdown' ? (
      <FileText className="w-4 h-4 text-[#F5F5F4]" />
    ) : (
      <FileCode2 className="w-4 h-4 text-[#F5F5F4]" />
    );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard fallback ignored
    }
  };

  return (
    <div
      role="dialog"
      aria-label={`File viewer ${fileName}`}
      data-testid="file-preview-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[860px] h-[78vh] rounded-2xl bg-[#191918] border border-white/[0.12] shadow-[0_24px_70px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
      >
        {/* Top Bar with File Icon, Path, Preview | Raw Switcher */}
        <div className="h-12 px-4 bg-[#141413] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon}
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-[#F5F5F4] truncate font-mono">
                {filePath}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="File view mode"
              className="inline-flex p-0.5 rounded-lg bg-[#222220] border border-white/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'preview'}
                onClick={() => setMode('preview')}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'preview'
                    ? 'bg-[#353532] text-[#F5F5F4]'
                    : 'text-[#A8A29E] hover:text-[#F5F5F4]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'raw'}
                onClick={() => setMode('raw')}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'raw'
                    ? 'bg-[#353532] text-[#F5F5F4]'
                    : 'text-[#A8A29E] hover:text-[#F5F5F4]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Raw</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-8 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[12px] text-[#F5F5F4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close file viewer"
              className="w-8 h-8 rounded-lg hover:bg-white/[0.08] text-[#A8A29E] hover:text-[#F5F5F4] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 min-h-0 overflow-auto bg-[#191918]">
          {mode === 'preview' && supportsRichPreview ? (
            ext === '.html' || ext === '.htm' ? (
              <iframe
                title={fileName}
                sandbox=""
                srcDoc={content}
                className="w-full h-full border-0 bg-white"
              />
            ) : ext === '.svg' ? (
              <div className="h-full flex items-center justify-center p-8 bg-[#141413]">
                <img
                  src={svgDataUri}
                  alt={fileName}
                  className="max-w-full max-h-full object-contain rounded-xl border border-white/[0.08] bg-[#222220] p-4"
                />
              </div>
            ) : ext === '.csv' ? (
              <div className="p-4 overflow-auto">
                <table className="w-full border-collapse text-[12.5px] font-mono">
                  <tbody>
                    {csvRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? 'bg-[#222220] text-[#F5F5F4] font-semibold'
                            : 'border-t border-white/[0.06] text-[#D4D4CE]'
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 border-r border-white/[0.06] last:border-r-0">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 max-w-[740px] mx-auto">
                <MarkdownRenderer content={content} />
              </div>
            )
          ) : (
            <div className="p-3 font-mono text-[12px] leading-[1.55]">
              {lines.map((ln, idx) => (
                <div key={idx} className="flex gap-4 px-2 py-0.5 hover:bg-white/[0.03] rounded">
                  <span className="w-10 text-right text-[#6E6E68] select-none shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="text-[#E6E6E1] whitespace-pre-wrap break-all flex-1">
                    {ln || ' '}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

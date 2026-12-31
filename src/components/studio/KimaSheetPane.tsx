import React, { useMemo, useState } from 'react';
import { ArrowUpDown, CheckCircle2, Download, Table } from 'lucide-react';
import type { SheetWorkbookData, StudioArtifact } from '../../types/app';

interface KimaSheetPaneProps {
  artifact: StudioArtifact;
  content: string;
  folderPath?: string | null;
}

function parseWorkbook(artifact: StudioArtifact, raw: string): SheetWorkbookData {
  try {
    const parsed = JSON.parse(raw) as Partial<SheetWorkbookData>;
    if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
      return {
        title: parsed.title || artifact.title,
        sheets: parsed.sheets.map((s, i) => ({
          name: s.name || `Sheet ${i + 1}`,
          columns: Array.isArray(s.columns) ? s.columns.map(String) : ['Item', 'Value'],
          rows: Array.isArray(s.rows)
            ? s.rows.map((r) => (Array.isArray(r) ? r.map(String) : [String(r)]))
            : [],
        })),
        exportFileName: parsed.exportFileName,
      };
    }
  } catch {
    // Parse CSV fallback cleanly
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const splitCsv = (line: string) =>
    line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
  const columns = lines[0] ? splitCsv(lines[0]) : ['Task', 'Priority', 'Status'];
  const rows = lines.slice(1).map(splitCsv);
  return {
    title: artifact.title,
    sheets: [{ name: 'Overview', columns, rows }],
  };
}

function getBadgeClasses(cell: string): string | null {
  const v = cell.trim().toLowerCase();
  if (v === 'high' || v === 'urgent' || v === 'critical' || v === 'blocked') {
    return 'bg-white/[0.12] text-[#F5F5F4] border-white/[0.22]';
  }
  if (v === 'medium' || v === 'in progress' || v === 'pending' || v === 'review') {
    return 'bg-white/[0.06] text-[#D6D3D1] border-white/[0.12]';
  }
  if (v === 'done' || v === 'completed' || v === 'ready' || v === 'low' || v === 'approved') {
    return 'bg-white/[0.04] text-[#A8A29E] border-white/[0.09]';
  }
  return null;
}

export const KimaSheetPane: React.FC<KimaSheetPaneProps> = ({
  artifact,
  content,
  folderPath,
}) => {
  const workbook = useMemo(
    () => parseWorkbook(artifact, content),
    [artifact, content]
  );
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sortCol, setSortCol] = useState<{ idx: number; asc: boolean } | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const sheet = workbook.sheets[activeSheetIdx] ?? workbook.sheets[0];

  const sortedRows = useMemo(() => {
    if (!sheet) return [];
    if (!sortCol) return sheet.rows;
    const copy = [...sheet.rows];
    copy.sort((a, b) => {
      const av = String(a[sortCol.idx] ?? '');
      const bv = String(b[sortCol.idx] ?? '');
      return sortCol.asc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
    return copy;
  }, [sheet, sortCol]);

  const handleExportXlsx = async () => {
    const res = await window.kimaAPI?.studio.exportSheet({
      folderPath,
      workbook,
    });
    if (res?.ok && res.filePath) {
      setExportNotice(`Exported to ${res.filePath}`);
      window.setTimeout(() => setExportNotice(null), 4000);
    } else if (res?.error) {
      setExportNotice(res.error);
    }
  };

  return (
    <div
      data-testid="kima-sheet-pane"
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#191918]"
    >
      {/* Top Spreadsheet Toolbar */}
      <div className="px-4 py-2 border-b border-white/[0.07] bg-[#161615] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Table className="w-4 h-4 text-[#A8A29E] shrink-0" />
          <span className="text-[13px] font-medium text-[#F5F5F4] truncate">
            {workbook.title}
          </span>
          <span className="text-[11px] px-2 py-0.5 rounded bg-white/[0.06] text-[#A8A29E] font-mono">
            {sheet.rows.length} rows
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleExportXlsx()}
          className="h-7 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{folderPath ? 'Export .xlsx to Output/' : 'Export .xlsx'}</span>
        </button>
      </div>

      {exportNotice && (
        <div className="px-4 py-1.5 bg-white/[0.05] border-b border-white/[0.10] text-[11.5px] text-[#E7E5E4] flex items-center gap-1.5 shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{exportNotice}</span>
        </div>
      )}

      {/* Interactive Table */}
      <div className="flex-1 overflow-auto p-3">
        <div className="rounded-xl border border-white/[0.09] overflow-hidden bg-[#141413]">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="bg-[#20201E] border-b border-white/[0.08]">
                <th className="w-10 px-2.5 py-2 text-[11px] font-mono text-[#787872] border-r border-white/[0.06]">
                  #
                </th>
                {sheet.columns.map((col, idx) => (
                  <th
                    key={idx}
                    onClick={() =>
                      setSortCol((prev) =>
                        prev && prev.idx === idx
                          ? { idx, asc: !prev.asc }
                          : { idx, asc: true }
                      )
                    }
                    className="px-3 py-2 font-medium text-[#F5F5F4] border-r border-white/[0.06] last:border-r-0 cursor-pointer hover:bg-white/[0.04] select-none whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{col}</span>
                      <ArrowUpDown className="w-3 h-3 text-[#787872]" />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sortedRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-white/[0.03] transition-colors">
                  <td className="px-2.5 py-2 text-[11px] font-mono text-[#787872] border-r border-white/[0.05]">
                    {rIdx + 1}
                  </td>
                  {sheet.columns.map((_, cIdx) => {
                    const val = row[cIdx] ?? '';
                    const badge = getBadgeClasses(val);
                    return (
                      <td
                        key={cIdx}
                        className="px-3 py-2 text-[#DEDED9] border-r border-white/[0.05] last:border-r-0"
                      >
                        {badge ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${badge}`}
                          >
                            {val}
                          </span>
                        ) : (
                          <span>{val}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Sheet Tabs */}
      <div className="px-3 py-1.5 border-t border-white/[0.06] bg-[#161615] flex items-center gap-1.5 overflow-x-auto shrink-0">
        {workbook.sheets.map((s, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setActiveSheetIdx(idx);
              setSortCol(null);
            }}
            className={`h-7 px-3 rounded-lg text-[12px] cursor-pointer shrink-0 transition-colors ${
              idx === activeSheetIdx
                ? 'bg-[#262624] text-white border border-white/[0.12] font-medium'
                : 'text-[#8E8E87] hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>
    </div>
  );
};

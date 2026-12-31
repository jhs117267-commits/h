import { dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

export interface SheetTabInput {
  name: string;
  columns: string[];
  rows: string[][];
}

export interface SheetWorkbookInput {
  title: string;
  sheets: SheetTabInput[];
  exportFileName?: string;
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function sanitizeSheetName(raw: string, fallbackIndex: number): string {
  const cleaned = String(raw || `Sheet${fallbackIndex + 1}`)
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim()
    .slice(0, 30);
  return cleaned || `Sheet${fallbackIndex + 1}`;
}

export async function buildPureJsXlsxBuffer(
  workbook: SheetWorkbookInput
): Promise<Buffer> {
  const sheets =
    workbook.sheets && workbook.sheets.length > 0
      ? workbook.sheets
      : [{ name: 'Summary', columns: ['Item', 'Value'], rows: [] }];

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets
    .map(
      (_s, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_s, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF262624"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXml(sanitizeSheetName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
</workbook>`
  );

  sheets.forEach((sheet, sheetIdx) => {
    const allRows = [sheet.columns, ...sheet.rows];
    const rowXml = allRows
      .map((cols, rIdx) => {
        const rowNum = rIdx + 1;
        const cells = cols
          .map((val, cIdx) => {
            const cellRef = `${colIndexToLetter(cIdx)}${rowNum}`;
            const raw = String(val ?? '');
            const isNumeric =
              rIdx > 0 && raw.trim() !== '' && /^-?\d+(?:\.\d+)?$/.test(raw.trim());
            const styleAttr = rIdx === 0 ? ' s="1"' : '';
            if (isNumeric) {
              return `<c r="${cellRef}"${styleAttr}><v>${raw.trim()}</v></c>`;
            }
            return `<c r="${cellRef}" t="inlineStr"${styleAttr}><is><t>${escapeXml(raw)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rowNum}">${cells}</row>`;
      })
      .join('\n    ');

    zip.file(
      `xl/worksheets/sheet${sheetIdx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowXml}
  </sheetData>
</worksheet>`
    );
  });

  const arrayBuffer = await zip.generateAsync({ type: 'nodebuffer' });
  return Buffer.from(arrayBuffer);
}

export async function exportSheetWorkbookToOutput(params: {
  folderPath?: string | null;
  workbook: SheetWorkbookInput;
}): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  const safeBase =
    (params.workbook.exportFileName || params.workbook.title || 'kima-sheet')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/\.xlsx$/i, '') || 'kima-sheet';

  let destPath = '';
  if (params.folderPath && fs.existsSync(params.folderPath)) {
    const outDir = path.join(path.resolve(params.folderPath), 'Output');
    fs.mkdirSync(outDir, { recursive: true });
    destPath = path.join(outDir, `${safeBase}.xlsx`);
  } else {
    const res = await dialog.showSaveDialog({
      defaultPath: `${safeBase}.xlsx`,
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false };
    }
    destPath = res.filePath;
  }

  try {
    const buf = await buildPureJsXlsxBuffer(params.workbook);
    fs.writeFileSync(destPath, buf);
    return { ok: true, filePath: destPath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to export workbook.',
    };
  }
}

export interface MarkdownBlockSplit {
  settledBlocks: string[];
  frontierBlock: string;
}

/**
 * Splits streaming Markdown into settled top-level blocks and a single
 * trailing frontier block so React only re-parses the active trailing chunk.
 */
export function splitMarkdownForStreaming(
  markdown: string,
  isStreaming: boolean
): MarkdownBlockSplit {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!isStreaming) {
    return { settledBlocks: [normalized], frontierBlock: '' };
  }

  const lines = normalized.split('\n');
  const settledBlocks: string[] = [];
  let current: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
    }
    current.push(line);

    const isBlankBoundary = !inFence && line.trim() === '' && i < lines.length - 1;
    if (isBlankBoundary && current.length > 1) {
      settledBlocks.push(current.join('\n'));
      current = [];
    }
  }

  return {
    settledBlocks,
    frontierBlock: current.join('\n'),
  };
}

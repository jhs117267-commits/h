export function formatFinalResponse(rawText: string): string {
  let formatted = rawText.replace(/\r\n/g, '\n').trim();

  // Close any unclosed markdown code fence gracefully
  const fenceCount = (formatted.match(/```/g) ?? []).length;
  if (fenceCount % 2 !== 0) {
    formatted += '\n```';
  }

  // Collapse excessive blank lines while preserving markdown readability
  formatted = formatted.replace(/\n{4,}/g, '\n\n\n');
  return formatted;
}

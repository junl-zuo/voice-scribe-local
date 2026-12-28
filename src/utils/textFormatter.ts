export interface FormatOptions {
  /** Add two full-width spaces (　　) at the start of every paragraph */
  indent: boolean;
  /** Insert one blank line between paragraphs */
  blankLineBetween: boolean;
  /** Collapse excessive spaces and normalize line breaks */
  cleanWhitespace: boolean;
  /** Convert straight ASCII quotes ("...") to standard Chinese curly quotes (“...”) */
  fixQuotes?: boolean;
}

function fixChineseQuotesInLine(line: string): string {
  // Replace straight double quotes alternating open/close
  let openDouble = true;
  let result = line.replace(/"/g, () => {
    const q = openDouble ? '“' : '”';
    openDouble = !openDouble;
    return q;
  });
  // Normalize 3+ ASCII dots into standard Chinese ellipsis ……
  result = result.replace(/\.{3,}/g, '……');
  return result;
}

export function formatNovelText(raw: string, opts: FormatOptions): string {
  const normalized = raw.replace(/\r\n/g, '\n');
  const shouldFixQuotes = opts.fixQuotes !== false;
  const lines = normalized
    .split('\n')
    .map((line) => {
      // Strip leading full-width / half-width spaces and tabs
      let trimmed = line.replace(/^[\s\u3000]+/, '').replace(/[\s\u3000]+$/, '');
      if (opts.cleanWhitespace) {
        // Collapse repeated spaces inside a paragraph (keep single space for English words)
        trimmed = trimmed.replace(/[ \t]{2,}/g, ' ');
      }
      if (shouldFixQuotes) {
        trimmed = fixChineseQuotesInLine(trimmed);
      }
      return trimmed;
    })
    .filter((line) => line.length > 0);

  if (lines.length === 0) return '';

  const formatted = lines.map((line) => (opts.indent ? `\u3000\u3000${line}` : line));
  return formatted.join(opts.blankLineBetween ? '\n\n' : '\n');
}

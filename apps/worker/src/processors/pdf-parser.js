import { PDFParse } from 'pdf-parse';

const NUMERIC_KEYS = new Set([
  'qty',
  'quantity',
  'stock',
  'total',
  'amount',
  'revenue',
  'price'
]);

function normalizeKey(rawKey) {
  return rawKey.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function cleanValue(key, rawValue) {
  const trimmed = rawValue.trim();
  if (NUMERIC_KEYS.has(key)) {
    const stripped = trimmed.replace(/^[$€£¥]/, '').replace(/,/g, '').trim();
    if (stripped !== '' && !Number.isNaN(Number(stripped))) {
      return stripped;
    }
  }
  return trimmed;
}

function detectDelimiter(headerLine) {
  if (headerLine.includes('|')) return /\s*\|\s*/;
  if (headerLine.includes('\t')) return /\t+/;
  if (headerLine.includes(',')) return /\s*,\s*/;
  if (/\s{2,}/.test(headerLine)) return /\s{2,}/;
  return null;
}

function isSeparatorLine(line) {
  return /^[-=_|+\s]+$/.test(line);
}

function tryParseTable(lines) {
  if (lines.length < 2) return null;

  const delimiter = detectDelimiter(lines[0]);
  if (!delimiter) return null;

  const rawHeaders = lines[0]
    .split(delimiter)
    .map((h) => h.trim().toLowerCase())
    .filter((h, idx, arr) => !(h === '' && (idx === 0 || idx === arr.length - 1)));

  if (rawHeaders.length < 2) return null;

  const dataLines = lines.slice(1).filter((line) => !isSeparatorLine(line));
  if (dataLines.length === 0) return null;

  const rows = [];
  for (let i = 0; i < dataLines.length; i++) {
    const cells = dataLines[i]
      .split(delimiter)
      .map((c) => c.trim())
      .filter((c, idx, arr) => !(c === '' && (idx === 0 || idx === arr.length - 1)));

    if (cells.length < 2) {
      continue;
    }

    const data = {};
    for (let j = 0; j < rawHeaders.length; j++) {
      const key = rawHeaders[j] || `col_${j}`;
      data[key] = cleanValue(key, cells[j] ?? '');
    }
    rows.push({ rowNumber: i + 2, data });
  }

  if (rows.length === 0) return null;

  return { headers: rawHeaders, rows };
}

function tryParseKeyValueMetrics(rawText) {
  const blocks = rawText
    .split(/\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const kvRegex = /^([a-zA-Z][a-zA-Z0-9 _-]{0,40})\s*[:=]\s*(.+)$/;
  const rows = [];
  const headerSet = new Set();

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const data = {};

    for (const line of lines) {
      const match = kvRegex.exec(line);
      if (!match) continue;
      const key = normalizeKey(match[1]);
      const val = cleanValue(key, match[2]);
      if (key in data && Object.keys(data).length > 0) {
        rows.push({ rowNumber: rows.length + 1, data: { ...data } });
        for (const k of Object.keys(data)) delete data[k];
      }
      data[key] = val;
      headerSet.add(key);
    }

    if (Object.keys(data).length > 0) {
      rows.push({ rowNumber: rows.length + 1, data });
    }
  }

  if (rows.length === 0) return null;

  const headers = Array.from(headerSet);
  for (const row of rows) {
    for (const h of headers) {
      if (!(h in row.data)) {
        row.data[h] = '';
      }
    }
  }

  return { headers, rows };
}

/**
 * Parses a PDF buffer using pdf-parse and extracts structured rows (tables,
 * key-value metrics such as date/category/qty/total, or text lines) plus rawText.
 *
 * @param {Buffer | Uint8Array} buffer
 * @returns {Promise<{ headers: string[], rows: Array<{ rowNumber: number, data: Record<string, string> }>, rawText: string }>}
 */
export async function parsePdf(buffer) {
  if (!buffer || buffer.length === 0) {
    return { headers: [], rows: [], rawText: '' };
  }

  const parser = new PDFParse({ data: buffer });
  let rawText = '';
  try {
    const result = await parser.getText();
    rawText = (result?.text ?? '').trim();
  } finally {
    await parser.destroy().catch(() => {});
  }

  if (!rawText) {
    return { headers: [], rows: [], rawText: '' };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !/^--\s*\d+\s+of\s+\d+\s*--$/.test(l));

  const tableResult = tryParseTable(lines);
  if (tableResult) {
    return { ...tableResult, rawText };
  }

  const kvResult = tryParseKeyValueMetrics(rawText);
  if (kvResult) {
    return { ...kvResult, rawText };
  }

  return {
    headers: ['line'],
    rows: lines.map((line, index) => ({
      rowNumber: index + 1,
      data: { line }
    })),
    rawText
  };
}

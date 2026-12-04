/**
 * Parses an RFC-4180 style CSV string into headers and row objects.
 * @param {string} text
 * @returns {{ headers: string[], rows: Array<{ rowNumber: number, data: Record<string, string> }> }}
 */
export function parseCsv(text) {
  const cleanText = text.replace(/^\uFEFF/, '');
  const records = [];
  let current = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      current.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      current.push(field.trim());
      records.push(current);
      current = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      current.push(field.trim());
      records.push(current);
      current = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || current.length > 0) {
    current.push(field.trim());
    records.push(current);
  }

  const nonEmpty = records.filter((r) => r.some((cell) => cell !== ''));
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmpty[0].map((h) => h.toLowerCase());
  const rows = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const values = nonEmpty[i];
    const data = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j] || `col_${j}`;
      data[key] = values[j] ?? '';
    }
    rows.push({ rowNumber: i + 1, data });
  }

  return { headers, rows };
}

/**
 * Parses a numeric cell tolerating commas and common currency symbols/codes.
 * @param {unknown} val
 * @returns {number | null}
 */
export function parseFlexibleNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val)
    .replace(/[,$\u20AC\u00A3\u0631.\u0633\u062C.\u0645]/g, (m) => (m === '.' ? '.' : ''))
    .replace(/\b(SAR|EGP|USD|EUR|AED|QAR|KWD)\b/gi, '')
    .replace(/,/g, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Looks up a field value across common English, spaced, and Arabic column aliases.
 * @param {Record<string, unknown>} data
 * @param {string[]} aliases
 * @returns {unknown}
 */
export function findFieldValue(data, aliases) {
  if (!data || typeof data !== 'object') return undefined;
  for (const key of aliases) {
    if (data[key] !== undefined && data[key] !== '') return data[key];
  }
  const normalizedMap = new Map(
    Object.entries(data).map(([k, v]) => [k.trim().toLowerCase().replace(/[\s-]+/g, '_'), v])
  );
  for (const key of aliases) {
    const norm = key.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const val = normalizedMap.get(norm);
    if (val !== undefined && val !== '') return val;
  }
  return undefined;
}

/**
 * Validates a parsed row against basic domain rules.
 * @param {string} domain
 * @param {Record<string, unknown>} data
 * @returns {{ valid: boolean, error?: string, field?: string }}
 */
export function validateDomainRow(domain, data) {
  const entries = Object.entries(data).filter(([, v]) => v !== '' && v !== null && v !== undefined);
  if (entries.length === 0) {
    return { valid: false, error: 'Row contains no non-empty values', field: null };
  }

  if (domain === 'SALES') {
    const qtyRaw = findFieldValue(data, ['qty', 'quantity', 'units', 'count', 'الكمية', 'العدد']);
    if (qtyRaw !== undefined && qtyRaw !== '' && parseFlexibleNumber(qtyRaw) === null) {
      return { valid: false, error: `Invalid numeric quantity: "${qtyRaw}"`, field: 'qty' };
    }
    const totalRaw = findFieldValue(data, [
      'total',
      'total_amount',
      'amount',
      'revenue',
      'sales',
      'price',
      'الإجمالي',
      'المبلغ',
      'المبيعات'
    ]);
    if (totalRaw !== undefined && totalRaw !== '' && parseFlexibleNumber(totalRaw) === null) {
      return { valid: false, error: `Invalid numeric total: "${totalRaw}"`, field: 'total' };
    }
  }

  if (domain === 'INVENTORY') {
    const stockRaw = findFieldValue(data, ['qty', 'quantity', 'stock', 'الكمية', 'المخزون']);
    if (stockRaw !== undefined && stockRaw !== '' && parseFlexibleNumber(stockRaw) === null) {
      return { valid: false, error: `Invalid numeric stock quantity: "${stockRaw}"`, field: 'stock' };
    }
  }

  return { valid: true };
}

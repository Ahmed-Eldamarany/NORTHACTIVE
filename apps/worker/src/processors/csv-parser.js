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
    const qtyRaw = data.qty ?? data.quantity;
    if (qtyRaw !== undefined && qtyRaw !== '' && Number.isNaN(Number(qtyRaw))) {
      return { valid: false, error: `Invalid numeric quantity: "${qtyRaw}"`, field: 'qty' };
    }
    const totalRaw = data.total ?? data.amount ?? data.revenue;
    if (totalRaw !== undefined && totalRaw !== '' && Number.isNaN(Number(totalRaw))) {
      return { valid: false, error: `Invalid numeric total: "${totalRaw}"`, field: 'total' };
    }
  }

  if (domain === 'INVENTORY') {
    const stockRaw = data.qty ?? data.quantity ?? data.stock;
    if (stockRaw !== undefined && stockRaw !== '' && Number.isNaN(Number(stockRaw))) {
      return { valid: false, error: `Invalid numeric stock quantity: "${stockRaw}"`, field: 'stock' };
    }
  }

  return { valid: true };
}

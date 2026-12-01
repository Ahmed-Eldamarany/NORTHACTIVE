import * as XLSX from 'xlsx';

/**
 * Parses an Excel (.xlsx / .xls) buffer into normalized lowercase headers and row objects,
 * matching the output contract of parseCsv().
 *
 * @param {Buffer | Uint8Array} buffer
 * @returns {{ headers: string[], rows: Array<{ rowNumber: number, data: Record<string, string> }> }}
 */
export function parseExcel(buffer) {
  if (!buffer || buffer.length === 0) {
    return { headers: [], rows: [] };
  }

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return { headers: [], rows: [] };
  }

  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) {
    return { headers: [], rows: [] };
  }

  const records = XLSX.utils.sheet_to_json(firstSheet, {
    header: 1,
    raw: false,
    defval: ''
  });

  const nonEmpty = records.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
  );

  if (nonEmpty.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmpty[0].map((h) => String(h ?? '').trim().toLowerCase());
  const rows = [];

  for (let i = 1; i < nonEmpty.length; i++) {
    const values = nonEmpty[i];
    const data = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j] || `col_${j}`;
      data[key] = String(values[j] ?? '').trim();
    }
    rows.push({ rowNumber: i + 1, data });
  }

  return { headers, rows };
}

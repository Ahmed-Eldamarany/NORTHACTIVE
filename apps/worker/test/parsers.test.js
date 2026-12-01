import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseExcel } from '../src/processors/excel-parser.js';
import { parsePdf } from '../src/processors/pdf-parser.js';
import { validateDomainRow } from '../src/processors/csv-parser.js';

function createXlsxBuffer(rows) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function escapePdfString(str) {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildMinimalPdfBuffer(lines) {
  const textOps = lines
    .map((line, idx) => {
      const escaped = escapePdfString(line);
      return idx === 0 ? `(${escaped}) Tj` : `0 -16 Td (${escaped}) Tj`;
    })
    .join('\n');

  const streamContent = `BT\n/F1 12 Tf\n72 720 Td\n${textOps}\nET\n`;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

describe('Worker: Excel Parser', () => {
  it('returns empty headers and rows for empty buffer or empty sheet', () => {
    assert.deepEqual(parseExcel(Buffer.alloc(0)), { headers: [], rows: [] });

    const emptyBuf = createXlsxBuffer([]);
    assert.deepEqual(parseExcel(emptyBuf), { headers: [], rows: [] });
  });

  it('parses xlsx buffer with normalized lowercase headers and trimmed values', () => {
    const buf = createXlsxBuffer([
      ['  Date ', 'Category', 'Qty', 'Total', ''],
      ['2026-01-15', ' Electronics ', 5, 199.5, 'extra'],
      ['', '', '', '', ''],
      ['2026-01-16', 'Apparel', 'bad', 40]
    ]);

    const parsed = parseExcel(buf);
    assert.deepEqual(parsed.headers, ['date', 'category', 'qty', 'total', '']);
    assert.equal(parsed.rows.length, 2);

    assert.deepEqual(parsed.rows[0], {
      rowNumber: 2,
      data: {
        date: '2026-01-15',
        category: 'Electronics',
        qty: '5',
        total: '199.5',
        col_4: 'extra'
      }
    });

    assert.equal(validateDomainRow('SALES', parsed.rows[0].data).valid, true);
    assert.equal(validateDomainRow('SALES', parsed.rows[1].data).valid, false);
  });
});

describe('Worker: PDF Parser', () => {
  it('returns empty structure for empty buffer', async () => {
    const parsed = await parsePdf(Buffer.alloc(0));
    assert.deepEqual(parsed, { headers: [], rows: [], rawText: '' });
  });

  it('extracts key-value metrics (date, category, qty, total) from PDF', async () => {
    const pdfBuf = buildMinimalPdfBuffer([
      'Date: 2026-02-01',
      'Category: Footwear',
      'Qty: 12',
      'Total: $480.00'
    ]);

    const parsed = await parsePdf(pdfBuf);
    assert.deepEqual(parsed.headers, ['date', 'category', 'qty', 'total']);
    assert.equal(parsed.rows.length, 1);
    assert.deepEqual(parsed.rows[0], {
      rowNumber: 1,
      data: {
        date: '2026-02-01',
        category: 'Footwear',
        qty: '12',
        total: '480.00'
      }
    });
    assert.ok(parsed.rawText.includes('Footwear'));
    assert.equal(validateDomainRow('SALES', parsed.rows[0].data).valid, true);
  });

  it('extracts pipe-delimited table rows from PDF', async () => {
    const pdfBuf = buildMinimalPdfBuffer([
      'Date | Category | Qty | Total',
      '2026-02-01 | Books | 3 | 45.50',
      '2026-02-02 | Music | 2 | 30.00'
    ]);

    const parsed = await parsePdf(pdfBuf);
    assert.deepEqual(parsed.headers, ['date', 'category', 'qty', 'total']);
    assert.equal(parsed.rows.length, 2);
    assert.deepEqual(parsed.rows[0], {
      rowNumber: 2,
      data: {
        date: '2026-02-01',
        category: 'Books',
        qty: '3',
        total: '45.50'
      }
    });
    assert.deepEqual(parsed.rows[1], {
      rowNumber: 3,
      data: {
        date: '2026-02-02',
        category: 'Music',
        qty: '2',
        total: '30.00'
      }
    });
  });

  it('falls back to line records for unstructured PDF text', async () => {
    const pdfBuf = buildMinimalPdfBuffer([
      'Quarterly Operations Summary',
      'All warehouses operating normally.'
    ]);

    const parsed = await parsePdf(pdfBuf);
    assert.deepEqual(parsed.headers, ['line']);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0].data.line, 'Quarterly Operations Summary');
    assert.equal(parsed.rows[1].data.line, 'All warehouses operating normally.');
    assert.ok(parsed.rawText.includes('Quarterly Operations Summary'));
  });
});

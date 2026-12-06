import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Clock, Download, Eye, FileText, Loader2, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { api } from '../lib/api.js';
import { FilePreviewModal } from './FilePreviewModal.jsx';

const DOMAINS = ['SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

const DOMAIN_EXPECTED_ALIASES = {
  SALES: ['qty', 'quantity', 'total', 'total_amount', 'amount', 'revenue', 'sales', 'price', 'الكمية', 'الإجمالي', 'المبلغ', 'السعر', 'المبيعات'],
  INVENTORY: ['qty', 'quantity', 'stock', 'sku', 'product', 'الكمية', 'المخزون', 'المنتج'],
  PRODUCTS: ['sku', 'product', 'name', 'price', 'unit_price', 'المنتج', 'السعر', 'الاسم', 'الصنف'],
  CUSTOMERS: ['customer', 'email', 'phone', 'name', 'العميل', 'الهاتف', 'الاسم'],
  SUPPLIERS: ['supplier', 'vendor', 'email', 'phone', 'name', 'المورد', 'الاسم']
};

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function checkDomainMismatch(headers, domain) {
  if (!headers || headers.length === 0) return false;
  const expected = DOMAIN_EXPECTED_ALIASES[domain] || [];
  const normHeaders = headers.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  return !expected.some((alias) => normHeaders.includes(alias.toLowerCase()));
}

export function DataVaultPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const fileInputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [domain, setDomain] = useState('SALES');
  const [files, setFiles] = useState([]);
  const [imports, setImports] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [inspectFile, setInspectFile] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadVault = useCallback(async () => {
    setRefreshing(true);
    try {
      const [fileList, importList] = await Promise.all([api.listFiles(ctx), api.listImports(ctx)]);
      setFiles(fileList || []);
      setImports(importList || []);
    } catch (err) {
      setError(err.message || 'Failed to load Data Vault');
    } finally {
      setRefreshing(false);
    }
  }, [ctx]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const hasActiveJobs = imports.some((j) => j.status === 'PENDING' || j.status === 'PROCESSING');

  useEffect(() => {
    if (!hasActiveJobs) return undefined;
    const timer = setInterval(() => {
      loadVault();
    }, 2000);
    return () => clearInterval(timer);
  }, [hasActiveJobs, loadVault]);

  async function handleFileSelect(selected) {
    setFile(selected);
    setError('');
    if (!selected) {
      setPreview(null);
      return;
    }
    const name = (selected.name || '').toLowerCase();
    try {
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const text = (await selected.slice(0, 65536).text()).replace(/^\uFEFF/, '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
        if (lines.length > 0) {
          const headers = parseCsvLine(lines[0]);
          const rows = lines.slice(1, 6).map((l) => parseCsvLine(l));
          setPreview({ kind: 'table', headers, rows, totalPreviewed: rows.length });
          return;
        }
      } else if (name.endsWith('.json')) {
        const text = await selected.slice(0, 131072).text();
        const parsed = JSON.parse(text);
        const items = (Array.isArray(parsed) ? parsed : [parsed]).slice(0, 5);
        if (items.length > 0 && typeof items[0] === 'object' && items[0] !== null) {
          const headers = Object.keys(items[0]);
          const rows = items.map((obj) => headers.map((h) => String(obj[h] ?? '')));
          setPreview({ kind: 'table', headers, rows, totalPreviewed: rows.length });
          return;
        }
      }
      setPreview({ kind: 'binary', fileName: selected.name, sizeBytes: selected.size });
    } catch {
      setPreview({ kind: 'binary', fileName: selected.name, sizeBytes: selected.size });
    }
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setError(isAr ? 'اختر ملف CSV أو JSON أو Excel أو PDF أولاً.' : 'Please select a CSV, JSON, Excel, or PDF file.');
      return;
    }
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const res = await api.uploadFile(ctx, file, domain);
      setMessage(
        isAr
          ? `تم رفع "${res.file.originalFilename}" (${res.file.sizeBytes} بايت) وبدأت المعالجة في الخلفية.`
          : `Uploaded "${res.file.originalFilename}" (${res.file.sizeBytes} bytes)${
              res.importJob ? ` and queued ${res.importJob.domain} ingestion job.` : '.'
            }`
      );
      setFile(null);
      setPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadVault();
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteFile(fileItem) {
    const confirmed = window.confirm(
      isAr
        ? `هل تريد حذف "${fileItem.originalFilename}" والتراجع عن كل صفوفه من التحليلات؟`
        : `Delete "${fileItem.originalFilename}" and roll back its imported rows from Analytics?`
    );
    if (!confirmed) return;
    setDeletingId(fileItem.id);
    setError('');
    setMessage('');
    try {
      const res = await api.deleteFile(ctx, fileItem.id);
      setMessage(
        isAr
          ? `تم حذف "${fileItem.originalFilename}" والتراجع عن ${res.removedRecords ?? 0} صف من التحليلات.`
          : `Deleted "${fileItem.originalFilename}" and rolled back ${res.removedRecords ?? 0} analytics row(s).`
      );
      await loadVault();
    } catch (err) {
      setError(err.message || 'Delete failed');
    } finally {
      setDeletingId('');
    }
  }

  return (
    <section aria-labelledby="vault-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="vault-heading" className="text-xl font-bold text-[var(--na-text)]">
            {isAr ? 'خزنة البيانات واستيراد الملفات' : 'Data Vault & File Ingestion'}
          </h2>
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'ارفع ملفات CSV وExcel وJSON وPDF بأمان إلى MinIO وابدأ التحليل تلقائياً.'
              : 'Upload CSV, Excel, JSON, or PDF files securely to MinIO and queue background normalization.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadVault}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3.5 py-1.5 text-sm font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[var(--na-gold)] ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      <form
        onSubmit={handleUpload}
        className="na-glass-card flex flex-wrap items-end gap-4 rounded-2xl p-5"
      >
        <div className="min-w-[220px] flex-1">
          <label htmlFor="vault-file-input" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
            {isAr ? 'اختر ملفاً' : 'Select File'}
          </label>
          <input
            ref={fileInputRef}
            id="vault-file-input"
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,.json,.txt"
            onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
            className="mt-1.5 block w-full text-sm text-[var(--na-muted)] file:me-3 file:rounded-xl file:border file:border-[var(--na-border)] file:bg-[var(--na-surface-elevated)] file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-[var(--na-gold-bright)]"
          />
        </div>

        <div>
          <label htmlFor="vault-domain-select" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
            {isAr ? 'القسم المستهدف' : 'Ingestion Domain'}
          </label>
          <select
            id="vault-domain-select"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="na-input mt-1.5 min-h-[40px] rounded-xl px-3 py-1.5 text-sm"
          >
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <motion.button
          type="submit"
          disabled={uploading}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.99 }}
          className="na-btn-gold inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{isAr ? 'جاري الرفع...' : 'Uploading...'}</span>
            </>
          ) : (
            <>
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              <span>{isAr ? 'رفع ومعالجة' : 'Upload & Ingest'}</span>
            </>
          )}
        </motion.button>
      </form>

      {preview && (
        <div className="na-glass-card rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--na-gold)]">
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>
                {preview.kind === 'table'
                  ? isAr
                    ? `معاينة سريعة قبل الرفع (أول ${preview.totalPreviewed} صفوف)`
                    : `Pre-Upload Preview (first ${preview.totalPreviewed} rows)`
                  : isAr
                    ? `ملف جاهز للرفع: ${preview.fileName}`
                    : `Ready to upload: ${preview.fileName}`}
              </span>
            </div>
            {preview.kind === 'binary' && (
              <span className="text-xs text-[var(--na-muted)]">
                {Math.round((preview.sizeBytes || 0) / 1024)} KB •{' '}
                {isAr ? 'سيتم استخراج الجدول تلقائياً في الخلفية' : 'Table will be parsed by Worker'}
              </span>
            )}
          </div>

          {preview.kind === 'table' && checkDomainMismatch(preview.headers, domain) && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-400"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isAr
                  ? `تنبيه: أعمدة الملف (${preview.headers.join(', ')}) لا تطابق الأعمدة المتوقعة لقسم ${domain}. تأكد أنك اخترت الشيت والقسم الصحيحين قبل الرفع.`
                  : `Warning: File columns (${preview.headers.join(', ')}) do not match expected ${domain} fields. Please double-check the file and selected domain before uploading.`}
              </span>
            </div>
          )}

          {preview.kind === 'table' && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--na-border)]">
              <table className="w-full text-start text-xs">
                <thead className="bg-[var(--na-table-head)] text-[var(--na-muted)]">
                  <tr>
                    {preview.headers.map((h, i) => (
                      <th key={`${h}-${i}`} className="px-3 py-2 text-start font-semibold">
                        {h || `col_${i + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--na-border-subtle)]">
                  {preview.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {preview.headers.map((_, cIdx) => (
                        <td key={cIdx} className="px-3 py-1.5 text-[var(--na-text)]">
                          {row[cIdx] ?? '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {message && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? `الملفات المحفوظة (${files.length})` : `Stored Files (${files.length})`}
            </h3>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {files.length === 0 ? (
              <li className="text-[var(--na-muted)]">
                {isAr ? 'لم يتم رفع أي ملفات بعد.' : 'No files uploaded yet.'}
              </li>
            ) : (
              files.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5"
                >
                  <span className="truncate font-medium text-[var(--na-text)]">{f.originalFilename}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-[var(--na-muted)]">
                      {f.status} • {f.sizeBytes} B
                    </span>
                    <button
                      type="button"
                      onClick={() => setInspectFile(f)}
                      title={isAr ? 'فتح ومعاينة الملف' : 'Open & preview file'}
                      aria-label={isAr ? `معاينة ${f.originalFilename}` : `Preview ${f.originalFilename}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)] text-[var(--na-gold)] transition hover:border-[var(--na-gold)]"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId === f.id}
                      onClick={async () => {
                        setDownloadingId(f.id);
                        setError('');
                        try {
                          await api.downloadFile(ctx, f.id, f.originalFilename);
                        } catch (err) {
                          setError(err.message || (isAr ? 'تعذر تحميل الملف.' : 'Could not download file.'));
                        } finally {
                          setDownloadingId('');
                        }
                      }}
                      title={isAr ? 'تحميل الملف' : 'Download file'}
                      aria-label={isAr ? `تحميل ${f.originalFilename}` : `Download ${f.originalFilename}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)] text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
                    >
                      {downloadingId === f.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === f.id}
                      onClick={() => handleDeleteFile(f)}
                      title={isAr ? 'حذف الملف والتراجع عن بياناته' : 'Delete file & rollback data'}
                      aria-label={isAr ? `حذف ${f.originalFilename}` : `Delete ${f.originalFilename}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {deletingId === f.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? `مهام المعالجة (${imports.length})` : `Import Jobs (${imports.length})`}
            </h3>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {imports.length === 0 ? (
              <li className="text-[var(--na-muted)]">
                {isAr ? 'لا توجد مهام معالجة حتى الآن.' : 'No import jobs queued yet.'}
              </li>
            ) : (
              imports.map((job) => (
                <li
                  key={job.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5"
                >
                  <span className="font-medium text-[var(--na-text)]">{job.domain}</span>
                  <span className="shrink-0 text-xs font-semibold text-[var(--na-gold)]">
                    {job.status} ({job.successfulRows}/{job.totalRows} {isAr ? 'صف' : 'rows'}
                    {job.failedRows > 0 ? ` • ${job.failedRows} ${isAr ? 'أخطاء' : 'failed'}` : ''})
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      {inspectFile && (
        <FilePreviewModal
          ctx={ctx}
          file={inspectFile}
          lang={lang}
          onClose={() => setInspectFile(null)}
        />
      )}
    </section>
  );
}

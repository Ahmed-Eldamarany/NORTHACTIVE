import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, FileText, Loader2, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { api } from '../lib/api.js';

const DOMAINS = ['SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

export function DataVaultPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const fileInputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [domain, setDomain] = useState('SALES');
  const [files, setFiles] = useState([]);
  const [imports, setImports] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState('');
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
            onChange={(e) => setFile(e.target.files?.[0] || null)}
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
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="text-xs text-[var(--na-muted)]">
                      {f.status} • {f.sizeBytes} B
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === f.id}
                      onClick={() => handleDeleteFile(f)}
                      title={isAr ? 'حذف الملف والتراجع عن بياناته' : 'Delete file & rollback data'}
                      aria-label={isAr ? `حذف ${f.originalFilename}` : `Delete ${f.originalFilename}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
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
    </section>
  );
}

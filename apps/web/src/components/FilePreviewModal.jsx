import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, X } from 'lucide-react';
import { api } from '../lib/api.js';

export function FilePreviewModal({ ctx, file, lang = 'en', onClose }) {
  const isAr = lang === 'ar';
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const loadSheet = useCallback(
    async (sheetName) => {
      if (!file) return;
      setLoading(true);
      setError('');
      try {
        const data = await api.previewFile(ctx, file.id, sheetName);
        setPreview(data);
      } catch (err) {
        setError(err.message || (isAr ? 'تعذر فتح معاينة الملف.' : 'Failed to preview file.'));
      } finally {
        setLoading(false);
      }
    },
    [ctx, file, isAr]
  );

  useEffect(() => {
    loadSheet(undefined);
  }, [loadSheet]);

  async function handleDownload() {
    if (!file) return;
    setDownloading(true);
    try {
      await api.downloadFile(ctx, file.id, file.originalFilename);
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر تحميل الملف.' : 'Failed to download file.'));
    } finally {
      setDownloading(false);
    }
  }

  if (!file) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="file-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="na-glass-card flex max-h-[88vh] w-full max-w-5xl flex-col rounded-2xl border-[var(--na-gold)]/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--na-border)] pb-3">
          <div className="min-w-0 flex-1">
            <h3 id="file-preview-title" className="flex items-center gap-2 truncate text-base font-bold text-[var(--na-text)]">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--na-gold)]" aria-hidden="true" />
              <span className="truncate">{file.originalFilename}</span>
            </h3>
            <p className="mt-0.5 text-xs text-[var(--na-muted)]">
              {file.status} • {Number(file.sizeBytes || 0).toLocaleString()} B
              {preview?.kind === 'table' && ` • ${preview.totalRows} ${isAr ? 'صف' : 'rows'}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="na-btn-gold inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold disabled:opacity-50"
            >
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              <span>{isAr ? 'تحميل الملف' : 'Download'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="cursor-pointer rounded-xl border border-[var(--na-border)] p-1.5 text-[var(--na-muted)] hover:text-[var(--na-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {preview?.sheetNames?.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-b border-[var(--na-border-subtle)] pb-2.5">
            {preview.sheetNames.map((sheetName) => (
              <button
                key={sheetName}
                type="button"
                onClick={() => loadSheet(sheetName)}
                className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  preview.activeSheet === sheetName
                    ? 'bg-[#E2B055]/20 text-[var(--na-gold)] ring-1 ring-[#E2B055]/50'
                    : 'border border-[var(--na-border)] text-[var(--na-muted)] hover:text-[var(--na-text)]'
                }`}
              >
                {sheetName}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4 flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--na-muted)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--na-gold)]" />
              <span>{isAr ? 'جاري قراءة محتوى الملف...' : 'Loading file contents...'}</span>
            </div>
          ) : error ? (
            <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
              {error}
            </div>
          ) : preview?.kind === 'table' ? (
            preview.headers.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--na-muted)]">
                {isAr ? 'الورقة فارغة.' : 'This sheet is empty.'}
              </p>
            ) : (
              <div className="overflow-auto rounded-xl border border-[var(--na-border)]">
                <table className="w-full border-collapse text-start text-xs">
                  <thead className="sticky top-0 bg-[var(--na-surface)] text-[var(--na-gold)]">
                    <tr className="border-b border-[var(--na-border)]">
                      <th className="px-3 py-2 text-start font-mono text-[10px] text-[var(--na-muted)]">#</th>
                      {preview.headers.map((header, idx) => (
                        <th key={idx} className="whitespace-nowrap px-3 py-2 text-start font-semibold">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--na-border-subtle)] bg-[var(--na-surface-subtle)]">
                    {preview.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[var(--na-surface)]">
                        <td className="px-3 py-2 font-mono text-[10px] text-[var(--na-muted)]">{rIdx + 1}</td>
                        {preview.headers.map((_, cIdx) => (
                          <td key={cIdx} className="max-w-[260px] truncate px-3 py-2 text-[var(--na-text)]" title={row[cIdx] ?? ''}>
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : preview?.kind === 'text' || (preview?.kind === 'pdf' && preview?.text) ? (
            <pre className="max-h-[60vh] overflow-auto rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4 text-xs whitespace-pre-wrap text-[var(--na-text)]">
              {preview.text}
            </pre>
          ) : (
            <div className="rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-8 text-center text-sm text-[var(--na-muted)]">
              <p>
                {preview?.kind === 'pdf'
                  ? isAr
                    ? 'ملفات PDF جاهزة للتحميل والمراجعة المباشرة عبر زر التحميل بالأعلى.'
                    : 'PDF files can be downloaded directly using the Download button above.'
                  : isAr
                    ? 'هذا النوع من الملفات غير قابل للمعاينة النصية. يمكنك تحميله لمراجعته.'
                    : 'Preview is not available for this binary format. Use Download to inspect it.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

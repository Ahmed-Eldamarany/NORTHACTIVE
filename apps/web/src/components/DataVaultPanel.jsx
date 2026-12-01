import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, FileText, Loader2, UploadCloud } from 'lucide-react';
import { api } from '../lib/api.js';

const DOMAINS = ['SALES', 'INVENTORY', 'PRODUCTS', 'CUSTOMERS', 'SUPPLIERS'];

export function DataVaultPanel({ ctx }) {
  const [file, setFile] = useState(null);
  const [domain, setDomain] = useState('SALES');
  const [files, setFiles] = useState([]);
  const [imports, setImports] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadVault = useCallback(async () => {
    try {
      const [fileList, importList] = await Promise.all([api.listFiles(ctx), api.listImports(ctx)]);
      setFiles(fileList || []);
      setImports(importList || []);
    } catch (err) {
      setError(err.message || 'Failed to load Data Vault');
    }
  }, [ctx]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setError('Please select a CSV, JSON, Excel, or PDF file.');
      return;
    }
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const res = await api.uploadFile(ctx, file, domain);
      setMessage(
        `Uploaded "${res.file.originalFilename}" (${res.file.sizeBytes} bytes)${
          res.importJob ? ` and queued ${res.importJob.domain} ingestion job.` : '.'
        }`
      );
      setFile(null);
      await loadVault();
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section aria-labelledby="vault-heading" className="space-y-6">
      <div>
        <h2 id="vault-heading" className="text-xl font-bold text-[#F8F4EA]">
          Data Vault &amp; File Ingestion
        </h2>
        <p className="text-sm text-slate-400">
          Upload CSV, Excel, JSON, or PDF files securely to MinIO and queue background normalization.
        </p>
      </div>

      <form
        onSubmit={handleUpload}
        className="na-glass-card flex flex-wrap items-end gap-4 rounded-2xl p-5"
      >
        <div className="min-w-[220px] flex-1">
          <label htmlFor="vault-file-input" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Select File
          </label>
          <input
            id="vault-file-input"
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,.json,.txt"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="mt-1.5 block w-full text-sm text-slate-300 file:mr-3 file:rounded-xl file:border file:border-[#E2B055]/30 file:bg-[#0E182D] file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-[#FAEAAC] hover:file:bg-[#15223D]"
          />
        </div>

        <div>
          <label htmlFor="vault-domain-select" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Ingestion Domain
          </label>
          <select
            id="vault-domain-select"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="mt-1.5 min-h-[40px] rounded-xl border border-[#E2B055]/25 bg-[#040812] px-3 py-1.5 text-sm text-[#F8F4EA]"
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
              <span>Uploading...</span>
            </>
          ) : (
            <>
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              <span>Upload &amp; Ingest</span>
            </>
          )}
        </motion.button>
      </form>

      {message && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#E2B055]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F8F4EA]">Stored Files ({files.length})</h3>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {files.length === 0 ? (
              <li className="text-slate-400">No files uploaded yet.</li>
            ) : (
              files.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2B055]/15 bg-[#040812]/80 px-3.5 py-2.5"
                >
                  <span className="truncate font-medium text-[#F8F4EA]">{f.originalFilename}</span>
                  <span className="text-xs text-slate-400">
                    {f.status} • {f.sizeBytes} B
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="na-glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#E2B055]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#F8F4EA]">Import Jobs ({imports.length})</h3>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {imports.length === 0 ? (
              <li className="text-slate-400">No import jobs queued yet.</li>
            ) : (
              imports.map((job) => (
                <li
                  key={job.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2B055]/15 bg-[#040812]/80 px-3.5 py-2.5"
                >
                  <span className="font-medium text-[#F8F4EA]">{job.domain}</span>
                  <span className="text-xs font-semibold text-[#FAEAAC]">
                    {job.status} ({job.successfulRows}/{job.totalRows} rows)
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

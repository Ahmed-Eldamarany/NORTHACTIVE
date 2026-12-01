import React, { useCallback, useEffect, useState } from 'react';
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
        <h2 id="vault-heading" className="text-xl font-semibold text-white">
          Data Vault &amp; File Ingestion
        </h2>
        <p className="text-sm text-slate-400">
          Upload CSV, Excel, JSON, or PDF files securely to MinIO and queue background normalization.
        </p>
      </div>

      <form
        onSubmit={handleUpload}
        className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
      >
        <div className="min-w-[220px] flex-1">
          <label htmlFor="vault-file-input" className="block text-sm font-medium text-slate-300">
            Select File
          </label>
          <input
            id="vault-file-input"
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,.json,.txt"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="mt-1 block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-slate-700"
          />
        </div>

        <div>
          <label htmlFor="vault-domain-select" className="block text-sm font-medium text-slate-300">
            Ingestion Domain
          </label>
          <select
            id="vault-domain-select"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            className="mt-1 min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
          >
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={uploading}
          className="min-h-[38px] rounded-lg bg-gradient-to-r from-[#E6BD6A] to-[#C28A2E] px-4 py-2 text-sm font-bold text-[#050A14] hover:brightness-110 disabled:opacity-50"
        >
          {uploading ? 'Uploading...' : 'Upload & Ingest'}
        </button>
      </form>

      {message && (
        <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h3 className="text-sm font-semibold text-white">Stored Files ({files.length})</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {files.length === 0 ? (
              <li className="text-slate-400">No files uploaded yet.</li>
            ) : (
              files.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                  <span className="truncate font-medium text-slate-200">{f.originalFilename}</span>
                  <span className="text-xs text-slate-400">{f.status} • {f.sizeBytes} B</span>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h3 className="text-sm font-semibold text-white">Import Jobs ({imports.length})</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {imports.length === 0 ? (
              <li className="text-slate-400">No import jobs queued yet.</li>
            ) : (
              imports.map((job) => (
                <li key={job.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                  <span className="font-medium text-slate-200">{job.domain}</span>
                  <span className="text-xs text-sky-300">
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

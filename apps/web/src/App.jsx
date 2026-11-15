import React, { useState, useEffect } from 'react';

export default function App() {
  const [apiStatus, setApiStatus] = useState('checking');
  const [latency, setLatency] = useState(null);

  useEffect(() => {
    const checkApi = async () => {
      const startTime = performance.now();
      try {
        const res = await fetch('http://localhost:5050/health/live');
        if (res.ok) {
          setLatency(Math.round(performance.now() - startTime));
          setApiStatus('online');
        } else {
          setApiStatus('offline');
        }
      } catch {
        setApiStatus('offline');
      }
    };

    checkApi();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 px-6 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 font-bold text-white shadow-lg shadow-sky-900/30">
              NA
            </div>
            <div>
              <span className="font-semibold tracking-tight text-white">NORTHACTIVE</span>
              <span className="ml-2 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs text-slate-400">
                v0.1.0 Foundation
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-2 text-xs">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                apiStatus === 'online'
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : apiStatus === 'offline'
                    ? 'bg-rose-400 shadow-[0_0_8px_#f87171]'
                    : 'bg-amber-400'
              }`}
            />
            <span className="text-slate-400">
              API{' '}
              {apiStatus === 'online'
                ? `Online (${latency}ms)`
                : apiStatus === 'offline'
                  ? 'Standby / Offline'
                  : 'Probing...'}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-12">
        <div className="max-w-2xl">
          <div className="inline-flex items-center space-x-2 rounded-full border border-sky-500/20 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-400">
            <span>Development Foundation Active</span>
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Business Operations & Data Intelligence OS
          </h1>
          <p className="mt-3 text-base text-slate-400">
            Initial monolithic architecture initialized. Frontend environment listening on port 2020. Core backend API
            ready on port 5050.
          </p>

          {/* Foundation Services Grid */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Frontend</div>
              <div className="mt-1 text-base font-medium text-white">React + Vite</div>
              <div className="mt-2 text-xs text-slate-500">Port 2020 • Tailwind CSS</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Backend</div>
              <div className="mt-1 text-base font-medium text-white">Express.js REST</div>
              <div className="mt-2 text-xs text-slate-500">Port 5050 • /api/v1</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Data & Queue</div>
              <div className="mt-1 text-base font-medium text-white">Postgres + Redis</div>
              <div className="mt-2 text-xs text-slate-500">Prisma ORM • BullMQ</div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 px-6 py-4 text-center text-xs text-slate-600">
        NORTHACTIVE Foundation • Task 001 Development Build
      </footer>
    </div>
  );
}

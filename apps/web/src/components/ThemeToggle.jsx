import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

function getSystemScheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getEffectiveScheme() {
  try {
    const stored = localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // ignore storage access errors
  }
  return getSystemScheme();
}

function syncMeta(schemeOrAuto) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = schemeOrAuto;
  }
}

export function ThemeToggle({ lang = 'en' }) {
  const isAr = lang === 'ar';
  const [renderedScheme, setRenderedScheme] = useState(() => getEffectiveScheme());

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setRenderedScheme(getEffectiveScheme());
    mq.addEventListener('change', handleChange);
    window.addEventListener('storage', handleChange);
    return () => {
      mq.removeEventListener('change', handleChange);
      window.removeEventListener('storage', handleChange);
    };
  }, []);

  function handleToggle() {
    const target = renderedScheme === 'dark' ? 'light' : 'dark';
    const system = getSystemScheme();
    try {
      if (target === system) {
        localStorage.removeItem('color-scheme');
        syncMeta('light dark');
      } else {
        localStorage.setItem('color-scheme', target);
        syncMeta(target);
      }
    } catch {
      syncMeta(target);
    }
    setRenderedScheme(target);
  }

  const isDark = renderedScheme === 'dark';

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{isAr ? 'نهاري' : 'Light'}</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{isAr ? 'ليلي' : 'Dark'}</span>
        </>
      )}
    </button>
  );
}

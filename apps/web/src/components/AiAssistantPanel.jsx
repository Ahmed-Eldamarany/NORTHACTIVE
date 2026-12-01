import React, { useState } from 'react';
import { api } from '../lib/api.js';

const SUGGESTED_QUESTIONS = [
  'إيه أفضل تصنيف من حيث الإيرادات؟',
  'اعرضلي ملخص أداء مساحة العمل',
  'What is the daily trend?'
];

export function AiAssistantPanel({ ctx }) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function askQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      const result = await api.queryAi(ctx, { question: trimmed });
      setMessages((prev) => [
        ...prev,
        { role: 'user', text: trimmed },
        {
          role: 'assistant',
          text: result.answer,
          mode: result.mode,
          citations: result.citations || []
        }
      ]);
      setQuestion('');
    } catch (err) {
      setError(err.message || 'AI query failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="ai-heading" className="space-y-5">
      <div>
        <h2 id="ai-heading" className="text-xl font-semibold text-white">
          NORTHACTIVE AI Assistant
        </h2>
        <p className="text-sm text-slate-400">
          Ask questions in Arabic or English — grounded strictly in your workspace&apos;s RLS-protected data.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            disabled={loading}
            className="min-h-[34px] rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300 hover:border-sky-500 hover:text-white"
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 min-h-[240px]">
        {messages.length === 0 ? (
          <p className="text-sm text-slate-400">Ask a question below to analyze your workspace metrics.</p>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-lg p-3 text-sm ${
                msg.role === 'user'
                  ? 'ml-auto max-w-xl bg-sky-600/20 border border-sky-500/30 text-white'
                  : 'mr-auto max-w-2xl bg-slate-950 border border-slate-800 text-slate-200'
              }`}
            >
              <p dir="auto">{msg.text}</p>
              {msg.citations?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">{msg.mode}</span>
                  {msg.citations.map((c, i) => (
                    <span key={i} className="rounded bg-slate-900 px-1.5 py-0.5">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex gap-3"
      >
        <label htmlFor="ai-question-input" className="visually-hidden">
          Ask NORTHACTIVE AI
        </label>
        <input
          id="ai-question-input"
          type="text"
          dir="auto"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="اسأل عن المبيعات أو الفروع أو أداء العمل..."
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="min-h-[40px] rounded-lg bg-gradient-to-r from-[#E6BD6A] to-[#C28A2E] px-5 py-2 text-sm font-bold text-[#050A14] hover:brightness-110 disabled:opacity-50"
        >
          {loading ? 'Analyzing...' : 'Ask AI'}
        </button>
      </form>
    </section>
  );
}

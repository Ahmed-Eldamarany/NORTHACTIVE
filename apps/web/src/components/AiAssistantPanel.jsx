import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Bot, Loader2, Send, Sparkles, User } from 'lucide-react';
import { api } from '../lib/api.js';

const SUGGESTED_QUESTIONS_AR = [
  'إيه أعلى فرع في المبيعات؟',
  'إيه الأصناف اللي مخزونها منخفض؟',
  'اعرضلي ملخص أداء مساحة العمل'
];

const SUGGESTED_QUESTIONS_EN = [
  'Which branch has the highest sales?',
  'Which items are low on stock?',
  'Show me the workspace performance summary'
];

export function AiAssistantPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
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
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
          <h2 id="ai-heading" className="text-xl font-bold text-[var(--na-text)]">
            {isAr ? 'مساعد NORTHACTIVE الذكي' : 'NORTHACTIVE AI Assistant'}
          </h2>
        </div>
        <p className="mt-1 text-sm text-[var(--na-muted)]">
          {isAr
            ? 'اسأل بالعربية أو الإنجليزية — إجابات مبنية حصرياً على بيانات مساحة عملك المعزولة.'
            : "Ask questions in Arabic or English — grounded strictly in your workspace's RLS-protected data."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(isAr ? SUGGESTED_QUESTIONS_AR : SUGGESTED_QUESTIONS_EN).map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            disabled={loading}
            className="min-h-[34px] rounded-full border border-[var(--na-border)] bg-[var(--na-surface)] px-3.5 py-1 text-xs font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      <div className="na-glass-card min-h-[260px] space-y-3 rounded-2xl p-5">
        {messages.length === 0 ? (
          <p className="text-sm text-[var(--na-muted)]">Ask a question below to analyze your workspace metrics.</p>
        ) : (
          messages.map((msg, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={`rounded-xl p-3.5 text-sm ${
                msg.role === 'user'
                  ? 'ms-auto max-w-xl border border-[var(--na-gold)]/40 bg-[#E2B055]/15 text-[var(--na-text)]'
                  : 'me-auto max-w-2xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] text-[var(--na-text)]'
              }`}
            >
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--na-gold)] uppercase">
                {msg.role === 'user' ? (
                  <>
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>You</span>
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>NORTHACTIVE AI</span>
                  </>
                )}
              </div>
              <p dir="auto">{msg.text}</p>
              {msg.citations?.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-[var(--na-muted)]">
                  <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 font-medium text-[var(--na-gold)]">
                    {msg.mode}
                  </span>
                  {msg.citations.map((c, i) => (
                    <span key={i} className="rounded bg-[var(--na-surface-elevated)] px-2 py-0.5">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </motion.div>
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
          placeholder={
            isAr
              ? 'اسأل عن المبيعات أو الفروع أو المخزون أو أداء العمل...'
              : 'Ask about sales, branches, low stock, or workspace performance...'
          }
          className="na-input flex-1 rounded-xl px-4 py-2.5 text-sm placeholder-slate-400"
        />
        <motion.button
          type="submit"
          disabled={loading || !question.trim()}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.99 }}
          className="na-btn-gold inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Analyzing...</span>
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Ask AI</span>
            </>
          )}
        </motion.button>
      </form>
    </section>
  );
}

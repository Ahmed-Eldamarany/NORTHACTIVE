import React, { useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';

function suggestionsFor(view, isAr) {
  if (view === 'optimizer') {
    return isAr
      ? ['اشرح الأرقام اللي على الصفحة', 'أي حل أنسب ليا؟', 'قارن الحلول الأربعة']
      : ['Explain the numbers on this page', 'Which plan should I adopt?', 'Compare the four plans'];
  }
  return isAr
    ? ['اشرح الأرقام اللي على الصفحة', 'ليه التصنيف ده أعلى قيمة؟', 'إيه الفترة اللي محتاج أركز عليها؟']
    : ['Explain the numbers on this page', 'Why is this category the highest?', 'Which period should I focus on?'];
}

export function AnalyticsDecisionChat({ ctx, lang = 'en', pageContext }) {
  const isAr = lang === 'ar';
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reading = buildReading(pageContext, isAr);
  const suggestions = suggestionsFor(pageContext?.view, isAr);

  async function ask(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError('');
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');
    try {
      const result = await api.queryAi(ctx, { question: trimmed, pageContext });
      setMessages((prev) => [...prev, { role: 'assistant', text: result.answer }]);
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر الرد على السؤال.' : 'Could not answer that question.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="na-glass-card grid gap-4 rounded-2xl p-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[var(--na-text)]">
            {isAr ? 'اقرأ الصفحة واتخذ القرار' : 'Read the page, then decide'}
          </h3>
        </div>
        <p className="text-xs leading-relaxed text-[var(--na-muted)]">{reading}</p>
        {pageContext?.chosenScenario ? (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {isAr
              ? `الحل المعتمد: ${labelOf(pageContext.chosenScenario, pageContext.scenarios)}`
              : `Adopted plan: ${labelOf(pageContext.chosenScenario, pageContext.scenarios)}`}
          </p>
        ) : (
          <p className="text-xs text-[var(--na-muted)]">
            {isAr
              ? 'من «بحوث العمليات» راجع الحل الرياضي الأمثل وتحليل الحساسية وأسعار الظل لاتخاذ القرار الدقيق.'
              : 'Open OR Optimizer to review the exact Simplex LP solution, Sensitivity Analysis, and Shadow Prices.'}
          </p>
        )}
      </div>

      <div className="flex min-h-[220px] flex-col rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {suggestions.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => ask(item)}
              disabled={loading}
              className="rounded-full border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)] disabled:opacity-50"
            >
              {item}
            </button>
          ))}
        </div>

        <div
          className="flex-1 space-y-2 overflow-y-auto pe-1"
          style={{ maxHeight: 180 }}
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <p className="text-xs leading-relaxed text-[var(--na-muted)]">
              {isAr
                ? 'اسأل عن رقم، فترة، تصنيف، أو أي الحلول الأربعة يناسب هدفك.'
                : 'Ask about a number, a period, a category, or which of the four plans fits your goal.'}
            </p>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={`${msg.role}-${idx}`}
                className={`max-w-[95%] whitespace-pre-wrap rounded-xl px-3 py-2 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'ms-auto bg-[#E2B055]/20 text-[var(--na-text)]'
                    : 'me-auto border border-[var(--na-border)] bg-[var(--na-surface)] text-[var(--na-text)]'
                }`}
              >
                {msg.text}
              </div>
            ))
          )}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-[var(--na-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--na-gold)]" aria-hidden="true" />
              <span>{isAr ? 'بقرأ الأرقام...' : 'Reading the numbers...'}</span>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-2 text-xs text-rose-500">
            {error}
          </p>
        )}

        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <label htmlFor="analytics-ai-question" className="visually-hidden">
            {isAr ? 'سؤال للمساعد' : 'Question for the assistant'}
          </label>
          <input
            id="analytics-ai-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={isAr ? 'اسأل عن البيانات أو الحل المناسب...' : 'Ask about the data or the right plan...'}
            className="na-input min-h-[40px] flex-1 rounded-xl px-3 text-sm"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#E2B055] text-[#050A14] transition hover:opacity-90 disabled:opacity-45"
            aria-label={isAr ? 'إرسال السؤال' : 'Send question'}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}

function labelOf(id, scenarios) {
  const row = (scenarios || []).find((s) => s.id === id);
  if (!row) return id;
  return row.label;
}

function buildReading(pageContext, isAr) {
  if (!pageContext) {
    return isAr ? 'حمّل المؤشرات الأول وبعدين اسأل.' : 'Load the metrics first, then ask.';
  }
  const value = Number(pageContext.totalValue || 0).toLocaleString();
  const records = pageContext.totalRecords ?? 0;
  const top = pageContext.topCategory
    ? isAr
      ? ` أعلى تصنيف ظاهر هو «${pageContext.topCategory}» بقيمة ${Number(pageContext.topCategoryAmount || 0).toLocaleString()}.`
      : ` The highest visible category is "${pageContext.topCategory}" at ${Number(pageContext.topCategoryAmount || 0).toLocaleString()}.`
    : '';
  const focus = pageContext.focusLabel
    ? isAr
      ? ` المحدد دلوقتي: ${pageContext.focusLabel}. ${pageContext.focusDetail || ''}`
      : ` Current focus: ${pageContext.focusLabel}. ${pageContext.focusDetail || ''}`
    : '';
  if (isAr) {
    return `قدامك ${records} سجل بإجمالي ${value}.${top}${focus} اضغط عمود أو تصنيف عشان تركز، واسأل المساعد لو الرقم مش واضح.`;
  }
  return `You are looking at ${records} records worth ${value}.${top}${focus} Click a bar or category to focus, then ask if a number is unclear.`;
}

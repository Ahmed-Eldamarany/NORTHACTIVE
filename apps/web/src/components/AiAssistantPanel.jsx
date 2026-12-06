import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  BrainCircuit,
  Building2,
  FileSpreadsheet,
  Fingerprint,
  Loader2,
  Save,
  Send,
  Sparkles,
  Trash2,
  User,
  Users
} from 'lucide-react';
import { api } from '../lib/api.js';

const SUGGESTED_QUESTIONS_AR = [
  'المكان ده شغال في إيه ومين العملاء؟',
  'حلل الأداء واديني القرارات المناسبة',
  'إيرادات النصف الثاني من السنة؟',
  'إيه اللي جوا الشيتات المرفوعة؟',
  'مين حضر بالبصمة النهاردة؟',
  'إيه أخبار فرع جدة؟'
];

const SUGGESTED_QUESTIONS_EN = [
  'What does this business do & who are the customers?',
  'Analyze performance & recommend decisions',
  'What is the revenue for H2 this year?',
  'What is inside the uploaded sheets?',
  'Who checked in via biometric attendance?',
  'Which items are low on stock?'
];

export function AiAssistantPanel({ ctx, lang = 'en' }) {
  const isAr = lang === 'ar';
  const chatEndRef = useRef(null);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [insights, setInsights] = useState({ branchesCount: 0, staffCount: 0, filesCount: 0, attendanceCount: 0 });
  const [showBrain, setShowBrain] = useState(false);

  const [businessType, setBusinessType] = useState('');
  const [productsServices, setProductsServices] = useState('');
  const [targetCustomers, setTargetCustomers] = useState('');
  const [businessGoals, setBusinessGoals] = useState('');
  const [learnedNotes, setLearnedNotes] = useState([]);

  const [loadingContext, setLoadingContext] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadContext = useCallback(async () => {
    setLoadingContext(true);
    try {
      const data = await api.getAiContext(ctx);
      const p = data?.profile || {};
      setBusinessType(p.businessType || '');
      setProductsServices(p.productsServices || '');
      setTargetCustomers(p.targetCustomers || '');
      setBusinessGoals(p.businessGoals || '');
      setLearnedNotes(p.learnedNotes || []);
      setInsights(data?.insights || { branchesCount: 0, staffCount: 0, filesCount: 0, attendanceCount: 0 });
      setMessages(
        (data?.chatHistory || []).map((m) => ({
          role: m.role,
          text: m.content,
          mode: m.mode,
          citations: m.citations || []
        }))
      );
    } catch {
      // Non-fatal fallback
    } finally {
      setLoadingContext(false);
    }
  }, [ctx]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  async function handleSaveBrain(e) {
    e.preventDefault();
    setSavingProfile(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateAiProfile(ctx, {
        businessType: businessType.trim() || null,
        productsServices: productsServices.trim() || null,
        targetCustomers: targetCustomers.trim() || null,
        businessGoals: businessGoals.trim() || null
      });
      setLearnedNotes(updated?.learnedNotes || learnedNotes);
      setNotice(isAr ? 'تم حفظ هوية النشاط في ذاكرة المساعد الذكي.' : 'Business Brain profile saved.');
    } catch (err) {
      setError(err.message || (isAr ? 'تعذر حفظ هوية النشاط.' : 'Could not save Business Brain.'));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleClearChat() {
    setError('');
    setNotice('');
    try {
      await api.clearAiHistory(ctx);
      setMessages([]);
      setNotice(isAr ? 'تم مسح سجل المحادثة.' : 'Chat history cleared.');
    } catch (err) {
      setError(err.message || 'Could not clear history');
    }
  }

  async function askQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    setNotice('');
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    try {
      const result = await api.queryAi(ctx, { question: trimmed });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: result.answer,
          mode: result.mode,
          citations: result.citations || []
        }
      ]);
      if (result.learnedNote) {
        setLearnedNotes((prev) => [
          ...prev.filter((n) => n.note !== result.learnedNote),
          { note: result.learnedNote, createdAt: new Date().toISOString() }
        ]);
      }
    } catch (err) {
      setError(err.message || 'AI query failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="ai-heading" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--na-gold)]" aria-hidden="true" />
            <h2 id="ai-heading" className="text-xl font-bold text-[var(--na-text)]">
              {isAr ? 'مساعد NORTHACTIVE التنفيذي الذكي' : 'NORTHACTIVE AI Business Copilot'}
            </h2>
          </div>
          <p className="mt-1 text-sm text-[var(--na-muted)]">
            {isAr
              ? 'يفهم طبيعة شغلك والعملاء، ويقرأ الشيتات المرفوعة، والفروع، والبصمة، ويتعلم من الشات.'
              : 'Understands your business, uploaded Excel/CSV sheets, branches, biometric attendance, and learns from chat.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBrain((v) => !v)}
            className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showBrain
                ? 'na-btn-gold border-transparent'
                : 'border-[var(--na-border)] bg-[var(--na-surface-elevated)] text-[var(--na-text)] hover:border-[var(--na-gold)]'
            }`}
          >
            <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'ذاكرة وهوية النشاط' : 'Business Brain'}</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--na-muted)] transition hover:border-rose-500/50 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'محادثة جديدة' : 'New Chat'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Connected Knowledge Strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3 py-1 text-[var(--na-text)]">
          <Building2 className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{insights.branchesCount} {isAr ? 'فروع' : 'Branches'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3 py-1 text-[var(--na-text)]">
          <Users className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{insights.staffCount} {isAr ? 'موظفين' : 'Staff'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3 py-1 text-[var(--na-text)]">
          <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{insights.filesCount} {isAr ? 'شيتات وملفات' : 'Sheets & Files'}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3 py-1 text-[var(--na-text)]">
          <Fingerprint className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{insights.attendanceCount} {isAr ? 'حركات بصمة' : 'Attendance'}</span>
        </span>
        {learnedNotes.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--na-gold)]/40 bg-[#E2B055]/10 px-3 py-1 font-semibold text-[var(--na-gold)]">
            <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{learnedNotes.length} {isAr ? 'حقائق متعلمة من الشات' : 'Learned from chat'}</span>
          </span>
        )}
      </div>

      {/* Collapsible Business Brain Profile */}
      {showBrain && (
        <form onSubmit={handleSaveBrain} className="na-glass-card space-y-4 rounded-2xl border-[var(--na-gold)]/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--na-text)]">
                <BrainCircuit className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
                <span>{isAr ? 'تعريف النشاط والعملاء للمساعد الذكي' : 'Business Brain — Activity & Customer Context'}</span>
              </h3>
              <p className="text-xs text-[var(--na-muted)]">
                {isAr
                  ? 'عرّف المساعد المكان ده شغال في إيه ومين عملاؤك، أو علّمه مباشرة من الشات (مثلاً: "احنا بنبيع...").'
                  : 'Tell the AI what this business sells, who your customers are, and your goals — or teach it directly in chat.'}
              </p>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="na-btn-gold inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold disabled:opacity-50"
            >
              {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>{isAr ? 'حفظ الذاكرة' : 'Save Brain'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--na-muted)]">{isAr ? 'مجال العمل / النشاط' : 'Business Activity / Industry'}</span>
              <input
                type="text"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value)}
                placeholder={isAr ? 'مثال: تجارة أجهزة الكاشير ونقاط البيع' : 'e.g. Retail POS Hardware & Smart Operations'}
                className="na-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--na-muted)]">{isAr ? 'المكان شغال بـ إيه؟ (المنتجات/الخدمات)' : 'Products & Services'}</span>
              <input
                type="text"
                value={productsServices}
                onChange={(e) => setProductsServices(e.target.value)}
                placeholder={isAr ? 'مثال: أجهزة POS، طابعات فواتير، قارئ باركود' : 'e.g. Smart POS terminals, thermal printers, scanners'}
                className="na-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--na-muted)]">{isAr ? 'مين العملاء؟' : 'Target Customers'}</span>
              <input
                type="text"
                value={targetCustomers}
                onChange={(e) => setTargetCustomers(e.target.value)}
                placeholder={isAr ? 'مثال: الكافيهات، الصيدليات، محلات التجزئة' : 'e.g. Cafes, pharmacies, retail chains in KSA'}
                className="na-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--na-muted)]">{isAr ? 'شغال لـ إيه؟ (الأهداف)' : 'Business Goals'}</span>
              <input
                type="text"
                value={businessGoals}
                onChange={(e) => setBusinessGoals(e.target.value)}
                placeholder={isAr ? 'مثال: رفع مبيعات جدة وتقليل نواقص المخزون' : 'e.g. Grow Jeddah sales & eliminate stockouts'}
                className="na-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </label>
          </div>

          {learnedNotes.length > 0 && (
            <div className="border-t border-[var(--na-border-subtle)] pt-3">
              <p className="text-[11px] font-semibold text-[var(--na-gold)]">
                {isAr ? 'معلومات تم تعلمها تلقائياً من الشات:' : 'Automatically learned from chat:'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {learnedNotes.map((item, idx) => (
                  <span
                    key={idx}
                    className="rounded-lg border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-2.5 py-1 text-xs text-[var(--na-text)]"
                  >
                    {item.note}
                  </span>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {(isAr ? SUGGESTED_QUESTIONS_AR : SUGGESTED_QUESTIONS_EN).map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            disabled={loading}
            className="min-h-[34px] cursor-pointer rounded-full border border-[var(--na-border)] bg-[var(--na-surface)] px-3.5 py-1 text-xs font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
          >
            {q}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      <div className="na-glass-card max-h-[460px] min-h-[260px] space-y-3 overflow-y-auto rounded-2xl p-5">
        {loadingContext ? (
          <div className="flex items-center gap-2 text-sm text-[var(--na-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--na-gold)]" />
            <span>{isAr ? 'جاري تحميل ذاكرة المساعد...' : 'Loading Business Brain & memory...'}</span>
          </div>
        ) : messages.length === 0 ? (
          <p className="text-sm text-[var(--na-muted)]">
            {isAr
              ? 'اسأل المساعد عن نشاط المكان، العملاء، الشيتات المرفوعة، البصمة، المبيعات، أو علّمه معلومة جديدة مباشرة في الشات.'
              : 'Ask about your business activity, customers, uploaded sheets, biometric attendance, sales, or teach it a new fact in chat.'}
          </p>
        ) : (
          messages.map((msg, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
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
                    <span>{isAr ? 'أنت' : 'You'}</span>
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>NORTHACTIVE AI</span>
                  </>
                )}
              </div>
              <p dir="auto" className="whitespace-pre-line leading-relaxed">
                {msg.text}
              </p>
              {msg.citations?.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-[var(--na-muted)]">
                  {msg.mode && (
                    <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 font-medium text-[var(--na-gold)]">
                      {msg.mode}
                    </span>
                  )}
                  {msg.citations.map((c, i) => (
                    <span key={i} className="rounded bg-[var(--na-surface)] px-2 py-0.5">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </motion.div>
          ))
        )}
        {loading && (
          <div className="me-auto flex max-w-xs items-center gap-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--na-muted)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--na-gold)]" />
            <span>{isAr ? 'جاري التحليل والرد...' : 'Analyzing & replying...'}</span>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex flex-wrap gap-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            isAr
              ? 'اسأل عن الشغل، العملاء، الشيتات، أو علّم المساعد معلومة جديدة...'
              : 'Ask about your business, customers, sheets, attendance, or teach a new fact...'
          }
          aria-label="AI question"
          className="na-input min-w-[260px] flex-1 rounded-xl px-4 py-2.5 text-sm"
        />
        <motion.button
          type="submit"
          disabled={loading || !question.trim()}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          className="na-btn-gold inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span>{isAr ? 'إرسال' : 'Ask AI'}</span>
        </motion.button>
      </form>
    </section>
  );
}

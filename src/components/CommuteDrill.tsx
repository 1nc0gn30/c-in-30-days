import { useEffect, useMemo, useState } from 'react';
import {
  C_DRILL_CARDS,
  type CDrillState,
  type ReviewRating,
  getDueCCards,
} from '../data/dailyToolkit';
import { copyToClipboard } from '../utils/clipboard';
import {
  Zap,
  RotateCw,
  CheckCircle2,
  XCircle,
  Clock,
  Flame,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';

interface CommuteDrillProps {
  state: CDrillState;
  onReview: (cardId: string, rating: ReviewRating) => void;
}

type DrillMode = 'flashcards' | 'quiz';

export function CommuteDrill({ state, onReview }: CommuteDrillProps) {
  const [mode, setMode] = useState<DrillMode>('flashcards');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [practiceAll, setPracticeAll] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [cardOffset, setCardOffset] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastXpFlash, setLastXpFlash] = useState<string | null>(null);

  const [secondsLeft, setSecondsLeft] = useState(300);
  const [timerActive, setTimerActive] = useState(false);

  useEffect(() => {
    if (!timerActive || secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActive, secondsLeft]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(C_DRILL_CARDS.map((c) => c.category)))],
    []
  );

  const filteredDeck = useMemo(
    () =>
      selectedCategory === 'All'
        ? C_DRILL_CARDS
        : C_DRILL_CARDS.filter((c) => c.category === selectedCategory),
    [selectedCategory]
  );

  const dueCards = useMemo(() => getDueCCards(filteredDeck, state), [filteredDeck, state]);
  const activeQueue = practiceAll || dueCards.length === 0 ? filteredDeck : dueCards;
  const activeCard = activeQueue.length > 0 ? activeQueue[cardOffset % activeQueue.length] : null;
  const activeBox = activeCard ? state.cards[activeCard.id]?.box ?? 1 : 1;

  const accuracyPct =
    state.totalReviewed > 0 ? Math.round((state.totalCorrect / state.totalReviewed) * 100) : 100;

  const masteredCount = useMemo(
    () => C_DRILL_CARDS.filter((c) => (state.cards[c.id]?.box ?? 1) >= 4).length,
    [state.cards]
  );

  const triggerReview = (rating: ReviewRating) => {
    if (!activeCard) return;
    if (!timerActive && secondsLeft > 0) setTimerActive(true);
    onReview(activeCard.id, rating);
    const xpMap: Record<ReviewRating, number> = { again: 5, good: 15, easy: 25 };
    setLastXpFlash(`+${xpMap[rating]} XP`);
    window.setTimeout(() => setLastXpFlash(null), 1100);
    setFlipped(false);
    setSelectedChoice(null);
    setCardOffset((n) => n + 1);
  };

  const handleSelectQuizChoice = (idx: number) => {
    if (!activeCard || selectedChoice !== null) return;
    if (!timerActive && secondsLeft > 0) setTimerActive(true);
    setSelectedChoice(idx);
    const ok = idx === activeCard.correctIndex;
    onReview(activeCard.id, ok ? 'good' : 'again');
    setLastXpFlash(ok ? '+15 XP' : '+5 XP');
    window.setTimeout(() => setLastXpFlash(null), 1100);
  };

  const handleCopySnippet = async (id: string, text: string) => {
    await copyToClipboard(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1400);
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-5">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-amber-700 font-bold">
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            5-Minute Commute Drill · SM-2 Spaced Repetition
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-0.5">
            C11 Pointers, Memory &amp; UB Recall Deck
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (secondsLeft === 0) {
                setSecondsLeft(300);
                setTimerActive(true);
              } else {
                setTimerActive((t) => !t);
              }
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-mono font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            title="Toggle 5-minute commute timer"
          >
            <Clock className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
            <span>{mins}:{secs}</span>
          </button>

          <div
            role="tablist"
            aria-label="Drill mode"
            className="inline-flex p-1 rounded-xl bg-slate-200/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'flashcards'}
              onClick={() => {
                setMode('flashcards');
                setFlipped(false);
                setSelectedChoice(null);
              }}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'flashcards'
                  ? 'bg-[#0B1120] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Flashcards
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'quiz'}
              onClick={() => {
                setMode('quiz');
                setFlipped(false);
                setSelectedChoice(null);
              }}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'quiz'
                  ? 'bg-[#0B1120] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rapid Quiz
            </button>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Due Now</div>
          <div className="text-lg font-mono font-bold text-amber-600 mt-0.5">
            {dueCards.length}
            <span className="text-xs font-normal text-slate-400">/{filteredDeck.length}</span>
          </div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Accuracy</div>
          <div className="text-lg font-mono font-bold text-emerald-600 mt-0.5">{accuracyPct}%</div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Flame className="w-3 h-3 text-amber-500" aria-hidden="true" />
            Drill Streak
          </div>
          <div className="text-lg font-mono font-bold text-slate-900 mt-0.5">
            {state.sessionStreak}
            <span className="text-xs font-normal text-slate-400"> (best {state.bestSessionStreak})</span>
          </div>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Drill XP</div>
          <div className="text-lg font-mono font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
            <span>+{state.drillXp}</span>
            {lastXpFlash && (
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                {lastXpFlash}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setSelectedCategory(cat);
              setCardOffset(0);
              setFlipped(false);
              setSelectedChoice(null);
            }}
            className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              selectedCategory === cat
                ? 'bg-[#0B1120] text-white border-[#0B1120]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {dueCards.length === 0 && !practiceAll && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-emerald-950">
                All {filteredDeck.length} C11 cards caught up!
              </p>
              <p className="text-xs text-emerald-800/80">
                Box 4–5 mastered: {masteredCount}/{C_DRILL_CARDS.length}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPracticeAll(true)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Practice Full Deck
          </button>
        </div>
      )}

      {/* Active Card */}
      {activeCard && (
        <section className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-3 bg-[#0B1120] text-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[11px] font-mono font-semibold">
                {activeCard.category}
              </span>
              <span className="text-xs font-mono text-slate-400 truncate">
                Card {(cardOffset % activeQueue.length) + 1}/{activeQueue.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0" title="Leitner Box (1–5)">
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Box {activeBox}/5
              </span>
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((b) => (
                  <span
                    key={b}
                    className={`w-2 h-2 rounded-full ${
                      b <= activeBox ? 'bg-amber-400' : 'bg-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
              {activeCard.prompt}
            </h3>

            {activeCard.code && (
              <pre className="p-3.5 rounded-xl bg-[#0B1120] text-amber-100 text-xs sm:text-sm font-mono overflow-x-auto leading-relaxed">
                <code>{activeCard.code}</code>
              </pre>
            )}

            {mode === 'flashcards' && (
              <>
                {!flipped ? (
                  <button
                    type="button"
                    onClick={() => setFlipped(true)}
                    className="w-full min-h-[52px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <RotateCw className="w-4 h-4" aria-hidden="true" />
                    Tap to Reveal C11 Answer &amp; Pattern
                  </button>
                ) : (
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4 space-y-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-amber-800 font-bold">
                        Answer
                      </span>
                      <p className="text-sm text-slate-800 leading-relaxed font-medium">
                        {activeCard.answer}
                      </p>
                      <p className="text-xs text-slate-600 pt-1.5 border-t border-amber-200/70">
                        <strong className="text-slate-900">Systems Gotcha:</strong> {activeCard.gotcha}
                      </p>
                    </div>

                    {activeCard.snippet && (
                      <div className="rounded-xl bg-[#0B1120] border border-slate-800 overflow-hidden">
                        <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
                          <span className="text-[10px] font-mono uppercase text-slate-400">
                            Safe C11 Idiom
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopySnippet(activeCard.id, activeCard.snippet!)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono text-amber-300 hover:bg-slate-800"
                          >
                            {copiedId === activeCard.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                          <code>{activeCard.snippet}</code>
                        </pre>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => triggerReview('again')}
                        className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-semibold text-xs sm:text-sm flex flex-col items-center justify-center"
                      >
                        <span>Again</span>
                        <span className="text-[10px] font-mono text-rose-600">1m · +5 XP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerReview('good')}
                        className="min-h-[48px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-semibold text-xs sm:text-sm flex flex-col items-center justify-center"
                      >
                        <span>Good</span>
                        <span className="text-[10px] font-mono text-amber-700">1–3d · +15 XP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerReview('easy')}
                        className="min-h-[48px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold text-xs sm:text-sm flex flex-col items-center justify-center"
                      >
                        <span>Easy</span>
                        <span className="text-[10px] font-mono text-emerald-600">4d+ · +25 XP</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'quiz' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2">
                  {activeCard.choices.map((choice, idx) => {
                    const picked = selectedChoice === idx;
                    const isCorrect = idx === activeCard.correctIndex;
                    const showResult = selectedChoice !== null;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={showResult}
                        onClick={() => handleSelectQuizChoice(idx)}
                        className={`w-full min-h-[48px] text-left px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium transition-colors flex items-center justify-between gap-2 ${
                          !showResult
                            ? 'bg-slate-50 hover:bg-amber-50 border-slate-200 hover:border-amber-300 text-slate-800'
                            : isCorrect
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                            : picked
                            ? 'bg-rose-50 border-rose-400 text-rose-900'
                            : 'bg-slate-50/50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <span className="min-w-0 break-words">{choice}</span>
                        {showResult && isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                        )}
                        {showResult && picked && !isCorrect && (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedChoice !== null && (
                  <div className="rounded-xl bg-[#0B1120] text-slate-100 p-4 space-y-2.5">
                    <p className="text-xs sm:text-sm leading-relaxed">{activeCard.answer}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-amber-300">{activeCard.gotcha}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChoice(null);
                          setCardOffset((n) => n + 1);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shrink-0"
                      >
                        Next Card →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

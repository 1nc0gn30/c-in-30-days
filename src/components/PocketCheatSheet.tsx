import { useMemo, useState } from 'react';
import { C_CHEAT_SHEET } from '../data/dailyToolkit';
import { copyToClipboard } from '../utils/clipboard';
import { BookMarked, Search, Copy, Check, X } from 'lucide-react';

export function PocketCheatSheet() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(C_CHEAT_SHEET.map((i) => i.category)))],
    []
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return C_CHEAT_SHEET.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.syntax.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  const handleCopy = async (id: string, syntax: string) => {
    await copyToClipboard(syntax);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-amber-700 font-bold">
            <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
            Offline C11 Reference · 1-Tap Copy
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-0.5">
            C11 Pointers, Memory, Format Specifiers &amp; Bitwise
          </h2>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {filtered.length}/{C_CHEAT_SHEET.length} snippets
        </span>
      </div>

      {/* Search */}
      <div className="relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search malloc, %zu, bitwise, qsort, snprintf, valgrind..."
          aria-label="Search C11 cheat sheet"
          className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Categories */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              category === cat
                ? 'bg-[#0B1120] text-white border-[#0B1120]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((item) => {
          const isCopied = copiedId === item.id;
          return (
            <article
              key={item.id}
              className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3 shadow-xs min-w-0"
            >
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-700 font-semibold">
                      {item.category}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug mt-0.5">
                      {item.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.syntax)}
                    aria-label={`Copy ${item.title}`}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold border inline-flex items-center gap-1 shrink-0 transition-colors ${
                      isCopied
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="p-3 rounded-xl bg-[#0B1120] text-amber-100 text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{item.syntax}</code>
                </pre>

                <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
              </div>

              <div className="flex flex-wrap gap-1 pt-1">
                {item.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-500"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
          <p className="text-sm text-slate-600">No C11 reference cards match “{query}”.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('All');
            }}
            className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-[#0B1120] text-white text-xs font-semibold"
          >
            Reset Filter
          </button>
        </div>
      )}
    </div>
  );
}

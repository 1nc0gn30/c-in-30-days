import { useState, useMemo } from 'react';
import {
  Cpu,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Binary,
  Ruler,
  Plus,
  Trash2,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';
import {
  C_TYPES,
  MEMORY_SCENARIOS,
  computeStructLayout,
  type AbiModel,
} from '../data/memoryScenarios';

type WorkbenchTab = 'memory' | 'bitmask' | 'sizeof';
type BitOp = '&' | '|' | '^' | '~' | '<<' | '>>';

const POINTER_CHEATS = [
  { expr: 'int *p = &x;', meaning: 'Store stack address of x inside pointer p' },
  { expr: '*p = 99;', meaning: 'Dereference p to write 99 into the pointee' },
  { expr: 'p->len', meaning: 'Access struct field via pointer; identical to (*p).len' },
  { expr: 'p + k', meaning: 'Advance address by k * sizeof(*p) bytes' },
  { expr: 'const int *p', meaning: 'Pointer to constant int (value read-only, p reassignable)' },
  { expr: 'int * const p', meaning: 'Constant pointer to int (p fixed, *p mutable)' },
];

function toBin8(n: number): string {
  return (n & 0xff).toString(2).padStart(8, '0');
}

function toHex8(n: number): string {
  return '0x' + (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function toSigned8(n: number): number {
  const u = n & 0xff;
  return u >= 128 ? u - 256 : u;
}

function renderInlineCode(text: string) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) =>
    part.startsWith('`') && part.endsWith('`') ? (
      <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[0.9em]">
        {part.slice(1, -1)}
      </code>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function MemoryLab() {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('memory');
  const [scenarioId, setScenarioId] = useState<string>(MEMORY_SCENARIOS[0].id);
  const [stepIndex, setStepIndex] = useState<number>(0);

  // Bitmask Workbench state (8-bit uint8_t interactive registers)
  const [regA, setRegA] = useState<number>(0b10110100);
  const [regB, setRegB] = useState<number>(0b00001111);
  const [bitOp, setBitOp] = useState<BitOp>('&');
  const [shiftAmt, setShiftAmt] = useState<number>(1);

  // sizeof & Struct Padding Workbench state
  const [abi, setAbi] = useState<AbiModel>('LP64');
  const [structFields, setStructFields] = useState<string[]>(['char', 'int', 'char', 'double']);

  const scenario = MEMORY_SCENARIOS.find((s) => s.id === scenarioId) || MEMORY_SCENARIOS[0];
  const currentStep = scenario.steps[stepIndex] || scenario.steps[0];
  const stackSlots = currentStep.slots.filter((s) => s.region === 'stack');
  const heapSlots = currentStep.slots.filter((s) => s.region === 'heap');
  const activePointers = currentStep.slots.filter((s) => Boolean(s.pointsTo));

  const bitResult = useMemo(() => {
    switch (bitOp) {
      case '&':
        return (regA & regB) & 0xff;
      case '|':
        return (regA | regB) & 0xff;
      case '^':
        return (regA ^ regB) & 0xff;
      case '~':
        return (~regA) & 0xff;
      case '<<':
        return (regA << shiftAmt) & 0xff;
      case '>>':
        return (regA >>> shiftAmt) & 0xff;
    }
  }, [regA, regB, bitOp, shiftAmt]);

  const bitExpr = useMemo(() => {
    if (bitOp === '~') return `uint8_t r = (uint8_t)(~${toHex8(regA)}); // ${toHex8(bitResult)}`;
    if (bitOp === '<<' || bitOp === '>>') {
      return `uint8_t r = (${toHex8(regA)}U ${bitOp} ${shiftAmt}) & 0xFF; // ${toHex8(bitResult)}`;
    }
    return `uint8_t r = ${toHex8(regA)}U ${bitOp} ${toHex8(regB)}U; // ${toHex8(bitResult)}`;
  }, [regA, regB, bitOp, shiftAmt, bitResult]);

  const structLayout = useMemo(
    () => computeStructLayout(structFields, abi),
    [structFields, abi]
  );

  const structByteCells = useMemo(() => {
    const cells: { byteIdx: number; label: string; isPad: boolean }[] = [];
    for (const r of structLayout.rows) {
      const startPad = r.offset - r.padBefore;
      for (let p = 0; p < r.padBefore; p++) {
        cells.push({ byteIdx: startPad + p, label: 'PAD', isPad: true });
      }
      for (let b = 0; b < r.size; b++) {
        cells.push({ byteIdx: r.offset + b, label: r.field[0].toUpperCase(), isPad: false });
      }
    }
    const tailStart = structLayout.totalSize - structLayout.tailPad;
    for (let t = 0; t < structLayout.tailPad; t++) {
      cells.push({ byteIdx: tailStart + t, label: 'PAD', isPad: true });
    }
    return cells;
  }, [structLayout]);

  const selectScenario = (id: string) => {
    setScenarioId(id);
    setStepIndex(0);
  };

  const toggleBit = (which: 'A' | 'B', bitIdx: number) => {
    const mask = 1 << bitIdx;
    if (which === 'A') setRegA((v) => (v ^ mask) & 0xff);
    else setRegB((v) => (v ^ mask) & 0xff);
  };

  const optimizeStructOrder = () => {
    setStructFields((prev) =>
      [...prev].sort((a, b) => {
        const sa = C_TYPES.find((t) => t.name === a)?.align[abi] ?? 1;
        const sb = C_TYPES.find((t) => t.name === b)?.align[abi] ?? 1;
        return sb - sa;
      })
    );
  };

  return (
    <section aria-label="Interactive C11 Memory, Bitmask, and sizeof Workbench" className="space-y-6">
      {/* Workbench Header + Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-amber-700 flex items-center gap-2 mb-1">
              <Cpu className="w-4 h-4" /> Interactive C11 Systems Workbench
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Pointers, Bitmasks &amp; <code>sizeof</code> Alignment
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="C11 Workbench tools"
            className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'memory'}
              onClick={() => setActiveTab('memory')}
              className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold min-h-[38px] whitespace-nowrap transition-colors ${
                activeTab === 'memory'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" /> Stack/Heap
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bitmask'}
              onClick={() => setActiveTab('bitmask')}
              className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold min-h-[38px] whitespace-nowrap transition-colors ${
                activeTab === 'bitmask'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Binary className="w-3.5 h-3.5 shrink-0" /> Bitmasks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sizeof'}
              onClick={() => setActiveTab('sizeof')}
              className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold min-h-[38px] whitespace-nowrap transition-colors ${
                activeTab === 'sizeof'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Ruler className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">sizeof</span>
              <span className="hidden sm:inline">sizeof &amp; Cheat</span>
            </button>
          </div>
        </div>

        {/* TAB 1: STACK/HEAP POINTER STEPPER (6 C11 SCENARIOS) */}
        {activeTab === 'memory' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-600 max-w-2xl">
                Step through 6 core C11 memory scenarios inspecting byte-addressed Stack frames, Heap blocks, pointer arrows, and Undefined Behavior hazards.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {currentStep.ubWarning ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-bold border ${
                      currentStep.ubWarning.severity === 'ub'
                        ? 'bg-rose-600 text-white border-rose-700'
                        : currentStep.ubWarning.severity === 'leak'
                        ? 'bg-rose-50 text-rose-900 border-rose-300'
                        : 'bg-amber-50 text-amber-900 border-amber-300'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {currentStep.ubWarning.code}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-semibold border bg-emerald-50 text-emerald-800 border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    SAFE · C11 OK
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-semibold border ${
                    currentStep.leakedBytes > 0
                      ? 'bg-rose-50 text-rose-900 border-rose-300'
                      : currentStep.liveHeapBytes > 0
                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {currentStep.leakedBytes > 0 ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      {currentStep.leakedBytes}B leaked
                    </>
                  ) : (
                    <>Heap: {currentStep.liveHeapBytes}B live · 0B leaked</>
                  )}
                </span>
              </div>
            </div>

            {/* 6 C11 Scenario Selector */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {MEMORY_SCENARIOS.map((item) => {
                const active = item.id === scenario.id;
                const hasUb = item.steps.some((st) => st.ubWarning?.severity === 'ub' || st.ubWarning?.severity === 'leak');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectScenario(item.id)}
                    className={`text-left p-3 sm:p-3.5 rounded-xl border transition-all min-h-[56px] ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-amber-500/40'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-amber-400 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className={`font-mono text-[10px] uppercase tracking-wider truncate ${active ? 'text-amber-400' : 'text-slate-500'}`}>
                        <span className="sm:hidden">{item.tag.replace('SCENARIO ', '#')}</span>
                        <span className="hidden sm:inline">{item.tag}</span>
                      </span>
                      {hasUb && (
                        <span className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold shrink-0 ${
                          active ? 'bg-rose-500/25 text-rose-200' : 'bg-rose-100 text-rose-700'
                        }`}>
                          UB
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-xs sm:text-sm leading-snug">{item.title}</div>
                  </button>
                );
              })}
            </div>

            {/* Scenario Summary + Active UB Banner */}
            {currentStep.ubWarning && (
              <div
                role="alert"
                className={`rounded-xl p-3.5 border flex items-start gap-2.5 ${
                  currentStep.ubWarning.severity === 'ub'
                    ? 'bg-rose-50 border-rose-300 text-rose-950'
                    : currentStep.ubWarning.severity === 'leak'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    currentStep.ubWarning.severity === 'caution' ? 'text-amber-600' : 'text-rose-600'
                  }`}
                />
                <div className="text-xs sm:text-sm leading-relaxed">
                  <strong className="font-mono uppercase mr-1.5">[{currentStep.ubWarning.code}]</strong>
                  {renderInlineCode(currentStep.ubWarning.detail)}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-[#0B1120] text-slate-100 rounded-2xl border border-slate-800 overflow-hidden flex flex-col">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-400 uppercase tracking-wider">
                    Trace · Step {stepIndex + 1} / {scenario.steps.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStepIndex(0)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-slate-800 min-h-[36px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </button>
                </div>

                <div className="p-3.5 sm:p-4 font-mono text-xs sm:text-sm space-y-1.5 flex-1">
                  {scenario.code.map((lineText, idx) => {
                    const isCurrent = idx === currentStep.line;
                    const isExecuted = idx < currentStep.line;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStepIndex(idx)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-2.5 transition-colors min-h-[44px] ${
                          isCurrent
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                            : isExecuted
                            ? 'text-slate-400 hover:bg-slate-800/60'
                            : 'text-slate-500 hover:bg-slate-800/60'
                        }`}
                      >
                        <span className={`w-4 text-right shrink-0 select-none ${isCurrent ? 'text-amber-400 font-bold' : 'text-slate-600'}`}>
                          {idx + 1}
                        </span>
                        <code className="break-words min-w-0">{lineText}</code>
                      </button>
                    );
                  })}
                </div>

                <div className="px-4 sm:px-5 py-4 bg-slate-900/90 border-t border-slate-800 space-y-3">
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {renderInlineCode(currentStep.note)}
                  </p>
                  {scenario.id === 'struct-padding' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('sizeof')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 font-mono text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Ruler className="w-3.5 h-3.5" />
                      Open Interactive sizeof() Padding Calculator →
                    </button>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                      disabled={stepIndex === 0}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-sm font-medium text-white min-h-[44px]"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => setStepIndex((i) => Math.min(scenario.steps.length - 1, i + 1))}
                      disabled={stepIndex === scenario.steps.length - 1}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-sm font-semibold text-white min-h-[44px]"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4 min-w-0">
                {/* Active Pointer Reference Arrows */}
                {activePointers.length > 0 && (
                  <div className="rounded-2xl bg-[#0B1120] border border-slate-800 p-3.5 sm:p-4 space-y-2">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                      Live Pointer Arrows (Indirection Map)
                    </div>
                    <div className="space-y-2">
                      {activePointers.map((ptr) => (
                        <div
                          key={`arrow-${ptr.address}-${ptr.label}`}
                          className={`flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border font-mono text-xs ${
                            ptr.dangling
                              ? 'bg-rose-950/70 border-rose-600/60 text-rose-200'
                              : 'bg-slate-900 border-slate-700 text-slate-100'
                          }`}
                        >
                          <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                            {ptr.label}
                          </span>
                          <span className="text-slate-400 text-[11px]">({ptr.address})</span>
                          <span className={`inline-flex items-center gap-1 font-bold ${ptr.dangling ? 'text-rose-400' : 'text-emerald-400'}`}>
                            <span className="hidden sm:inline">{ptr.dangling ? '─ ✕ ─' : '────'}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                          <span className={`px-2 py-0.5 rounded font-bold ${
                            ptr.dangling
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}>
                            {ptr.pointsTo}
                          </span>
                          {ptr.targetAddress && (
                            <span className="text-slate-400 text-[11px] ml-auto">@ {ptr.targetAddress}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stack Region */}
                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-amber-600" /> Stack Memory (Byte-Addressed)
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">High → Low</span>
                  </div>
                  <div className="space-y-2">
                    {stackSlots.map((slot) => (
                      <div
                        key={`${slot.address}-${slot.label}`}
                        className={`flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-xl border font-mono text-xs transition-all ${
                          slot.dangling
                            ? 'bg-rose-50 border-rose-400 text-rose-950'
                            : slot.padding
                            ? 'bg-amber-50/70 border-dashed border-amber-400 text-amber-900'
                            : slot.freed
                            ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                            : slot.highlighted
                            ? 'bg-amber-50 border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="sm:col-span-4 flex items-center gap-1.5 min-w-0">
                          <span className="text-slate-500 truncate">{slot.address}</span>
                          {slot.frame && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] shrink-0">
                              {slot.frame}
                            </span>
                          )}
                        </div>
                        <div className="sm:col-span-4 flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-slate-900 truncate">{slot.label}</span>
                          <span className="text-[10px] text-slate-500 shrink-0">({slot.bytes}B)</span>
                        </div>
                        <div className="sm:col-span-4 sm:text-right font-semibold text-amber-800 truncate">
                          {slot.value}
                          {slot.pointsTo ? ` → ${slot.pointsTo}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Heap Region */}
                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-600" /> Dynamic Heap (malloc / free)
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400">Manual Ownership</span>
                  </div>
                  {heapSlots.length === 0 ? (
                    <div className="px-4 py-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500 font-mono">
                      No heap allocations active in this scenario.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {heapSlots.map((slot) => (
                        <div
                          key={`${slot.address}-${slot.label}`}
                          className={`flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-xl border font-mono text-xs transition-all ${
                            slot.leaked
                              ? 'bg-rose-50 border-rose-400 text-rose-950'
                              : slot.dangling
                              ? 'bg-rose-100 border-rose-500 text-rose-950'
                              : slot.freed
                              ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                              : slot.highlighted
                              ? 'bg-emerald-50 border-emerald-300 text-slate-900'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <div className="sm:col-span-4 flex items-center gap-1.5 min-w-0">
                            <span className="text-slate-500 truncate">{slot.address}</span>
                            <span className="text-[10px] text-slate-500 shrink-0">({slot.bytes}B)</span>
                          </div>
                          <div className="sm:col-span-4 flex items-center gap-1.5 min-w-0">
                            <span className="font-bold truncate">{slot.label}</span>
                            {slot.leaked && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold shrink-0">
                                LEAK
                              </span>
                            )}
                          </div>
                          <div className="sm:col-span-4 sm:text-right font-semibold truncate">
                            {slot.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INTERACTIVE BITMASK & BITWISE WORKBENCH */}
        {activeTab === 'bitmask' && (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">
              Tap any bit (7..0) to toggle flags in <code>uint8_t</code> registers <strong>A</strong> and <strong>B</strong>, pick an operator, and inspect Binary, Hex, Unsigned, and Two&apos;s Complement Signed results.
            </p>

            {/* Register A */}
            <div className="rounded-xl bg-[#0B1120] text-slate-100 p-4 border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span className="text-amber-400 font-bold">Register A</span>
                <span className="text-slate-300">
                  {toHex8(regA)} · u8={regA} · i8={toSigned8(regA)}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                  const on = Boolean((regA >> bit) & 1);
                  return (
                    <button
                      key={bit}
                      type="button"
                      onClick={() => toggleBit('A', bit)}
                      className={`py-2 min-h-[48px] rounded-lg font-mono text-xs font-bold border transition-colors flex flex-col items-center justify-center ${
                        on
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      <span className="text-[9px] opacity-70">b{bit}</span>
                      <span>{on ? '1' : '0'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Operator Selector */}
            <div className="flex flex-wrap items-center gap-2">
              {(['&', '|', '^', '~', '<<', '>>'] as BitOp[]).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setBitOp(op)}
                  className={`px-3.5 py-2 min-h-[40px] rounded-xl font-mono text-xs font-bold border transition-colors ${
                    bitOp === op
                      ? 'bg-slate-900 text-amber-400 border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {op === '&'
                    ? '& AND'
                    : op === '|'
                    ? '| OR'
                    : op === '^'
                    ? '^ XOR'
                    : op === '~'
                    ? '~ NOT A'
                    : op === '<<'
                    ? '<< LSHIFT'
                    : '>> RSHIFT'}
                </button>
              ))}
              {(bitOp === '<<' || bitOp === '>>') && (
                <label className="inline-flex items-center gap-2 ml-auto font-mono text-xs text-slate-700 bg-slate-100 px-3 py-2 rounded-xl border border-slate-200">
                  <span>Shift by:</span>
                  <select
                    value={shiftAmt}
                    onChange={(e) => setShiftAmt(Number(e.target.value))}
                    className="bg-white border border-slate-300 rounded px-2 py-0.5 font-mono"
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Register B (when binary op) */}
            {(bitOp === '&' || bitOp === '|' || bitOp === '^') && (
              <div className="rounded-xl bg-[#0B1120] text-slate-100 p-4 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="text-sky-400 font-bold">Mask / Register B</span>
                  <span className="text-slate-300">
                    {toHex8(regB)} · u8={regB} · i8={toSigned8(regB)}
                  </span>
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                    const on = Boolean((regB >> bit) & 1);
                    return (
                      <button
                        key={bit}
                        type="button"
                        onClick={() => toggleBit('B', bit)}
                        className={`py-2 min-h-[48px] rounded-lg font-mono text-xs font-bold border transition-colors flex flex-col items-center justify-center ${
                          on
                            ? 'bg-sky-500 text-slate-950 border-sky-400'
                            : 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        <span className="text-[9px] opacity-70">b{bit}</span>
                        <span>{on ? '1' : '0'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Result Output */}
            <div className="rounded-xl bg-emerald-950 text-emerald-100 p-4 border border-emerald-700/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span className="text-emerald-300 font-bold uppercase tracking-wider">Result</span>
                <span>
                  0b{toBin8(bitResult)} · {toHex8(bitResult)} · u8={bitResult} · i8={toSigned8(bitResult)}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                  const on = Boolean((bitResult >> bit) & 1);
                  return (
                    <div
                      key={bit}
                      className={`py-2 rounded-lg font-mono text-xs font-bold text-center border ${
                        on
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                          : 'bg-slate-950/60 text-emerald-500/50 border-emerald-900'
                      }`}
                    >
                      {on ? '1' : '0'}
                    </div>
                  );
                })}
              </div>
              <pre className="p-2.5 rounded-lg bg-slate-950/80 text-amber-300 font-mono text-xs overflow-x-auto m-0">
                <code>{bitExpr}</code>
              </pre>
            </div>
          </div>
        )}

        {/* TAB 3: SIZEOF, STRUCT PADDING & POINTER CHEAT WORKBENCH */}
        {activeTab === 'sizeof' && (
          <div className="space-y-6">
            {/* ABI selector + sizeof table */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-700">
                  C11 Primitive <code>sizeof</code> Table
                </h3>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {(['LP64', 'LLP64', 'ILP32'] as AbiModel[]).map((model) => (
                    <button
                      key={model}
                      type="button"
                      onClick={() => setAbi(model)}
                      className={`px-2.5 py-1 rounded text-xs font-mono font-semibold ${
                        abi === model ? 'bg-slate-900 text-amber-400' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {model}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="bg-slate-900 text-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">sizeof</th>
                      <th className="px-3 py-2.5">alignof</th>
                      <th className="px-3 py-2.5">printf</th>
                      <th className="px-3 py-2.5 hidden sm:table-cell">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {C_TYPES.map((t) => (
                      <tr key={t.name} className="hover:bg-amber-50/40">
                        <td className="px-3 py-2 font-bold text-slate-900">{t.name}</td>
                        <td className="px-3 py-2 text-amber-700 font-bold">{t.size[abi]} B</td>
                        <td className="px-3 py-2 text-slate-600">{t.align[abi]} B</td>
                        <td className="px-3 py-2 text-emerald-700">{t.fmt}</td>
                        <td className="px-3 py-2 text-slate-500 font-sans hidden sm:table-cell">{t.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Interactive Struct Padding Calculator */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-800">
                    Struct Alignment &amp; Padding Simulator ({abi})
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Add or reorder fields to see why field order shrinks <code>sizeof(struct)</code>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={optimizeStructOrder}
                  className="px-3 py-1.5 min-h-[36px] rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-mono text-xs font-semibold"
                >
                  Auto-Pack Largest First
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['char', 'short', 'int', 'void *', 'double'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setStructFields((prev) => (prev.length < 8 ? [...prev, t] : prev))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-amber-500 text-xs font-mono text-slate-800"
                  >
                    <Plus className="w-3 h-3 text-amber-600" /> {t}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <span className="text-slate-400 text-[10px] uppercase block">sizeof(struct)</span>
                  <strong className="text-base text-slate-900">{structLayout.totalSize} bytes</strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <span className="text-slate-400 text-[10px] uppercase block">Padding Overhead</span>
                  <strong className={`text-base ${structLayout.paddingBytes > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {structLayout.paddingBytes} bytes
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <span className="text-slate-400 text-[10px] uppercase block">Alignment</span>
                  <strong className="text-base text-slate-900">{structLayout.maxAlign}-byte aligned</strong>
                </div>
              </div>

              {/* Visual Byte-by-Byte Padding Map */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-slate-500">
                  Live Byte Layout ({structLayout.totalSize} bytes total)
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {structByteCells.map((cell) => (
                    <div
                      key={cell.byteIdx}
                      title={`Byte +${cell.byteIdx}: ${cell.isPad ? 'Padding byte' : cell.label}`}
                      className={`py-1.5 rounded text-center font-mono text-[10px] font-bold border ${
                        cell.isPad
                          ? 'bg-rose-50 border-dashed border-rose-300 text-rose-600'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      }`}
                    >
                      <span className="block text-[8px] opacity-60">+{cell.byteIdx}</span>
                      {cell.label}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                {structLayout.rows.map((r) => (
                  <div
                    key={r.index}
                    className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-400">+{r.offset}B</span>
                      <span className="font-bold text-slate-900">{r.field}</span>
                      <span className="text-slate-500">({r.size}B)</span>
                      {r.padBefore > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                          +{r.padBefore}B pad before
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setStructFields((prev) =>
                          prev.length > 1 ? prev.filter((_, idx) => idx !== r.index) : prev
                        )
                      }
                      aria-label={`Remove ${r.field} field`}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {structLayout.tailPad > 0 && (
                  <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 font-mono text-[11px] text-amber-900">
                    Tail padding: +{structLayout.tailPad}B to align total size to multiple of {structLayout.maxAlign}B.
                  </div>
                )}
              </div>
            </div>

            {/* Pointer Syntax Cheat Card */}
            <div className="rounded-xl bg-[#0B1120] text-slate-100 p-4 border border-slate-800 space-y-2.5">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
                C Pointer &amp; Indirection Quick Cheat
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {POINTER_CHEATS.map((item) => (
                  <div key={item.expr} className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                    <code className="text-xs font-mono text-emerald-300 font-bold block">{item.expr}</code>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">{item.meaning}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

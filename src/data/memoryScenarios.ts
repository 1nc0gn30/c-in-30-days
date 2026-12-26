export type AbiModel = 'LP64' | 'LLP64' | 'ILP32';

export interface CTypeSpec {
  name: string;
  size: Record<AbiModel, number>;
  align: Record<AbiModel, number>;
  fmt: string;
  note: string;
}

export const C_TYPES: CTypeSpec[] = [
  { name: 'char', size: { LP64: 1, LLP64: 1, ILP32: 1 }, align: { LP64: 1, LLP64: 1, ILP32: 1 }, fmt: '%c', note: '1 byte (CHAR_BIT = 8)' },
  { name: 'short', size: { LP64: 2, LLP64: 2, ILP32: 2 }, align: { LP64: 2, LLP64: 2, ILP32: 2 }, fmt: '%hd', note: '16-bit signed integer' },
  { name: 'int', size: { LP64: 4, LLP64: 4, ILP32: 4 }, align: { LP64: 4, LLP64: 4, ILP32: 4 }, fmt: '%d', note: '32-bit signed (-2.1B..2.1B)' },
  { name: 'long', size: { LP64: 8, LLP64: 4, ILP32: 4 }, align: { LP64: 8, LLP64: 4, ILP32: 4 }, fmt: '%ld', note: '8B on Linux/macOS, 4B on Win64' },
  { name: 'long long', size: { LP64: 8, LLP64: 8, ILP32: 8 }, align: { LP64: 8, LLP64: 8, ILP32: 8 }, fmt: '%lld', note: 'Guaranteed >= 64 bits' },
  { name: 'float', size: { LP64: 4, LLP64: 4, ILP32: 4 }, align: { LP64: 4, LLP64: 4, ILP32: 4 }, fmt: '%f', note: 'IEEE-754 single precision' },
  { name: 'double', size: { LP64: 8, LLP64: 8, ILP32: 8 }, align: { LP64: 8, LLP64: 8, ILP32: 8 }, fmt: '%lf', note: 'IEEE-754 double precision' },
  { name: 'void *', size: { LP64: 8, LLP64: 8, ILP32: 4 }, align: { LP64: 8, LLP64: 8, ILP32: 4 }, fmt: '%p', note: 'Generic pointer width' },
  { name: 'size_t', size: { LP64: 8, LLP64: 8, ILP32: 4 }, align: { LP64: 8, LLP64: 8, ILP32: 4 }, fmt: '%zu', note: 'Return type of sizeof()' },
];

export interface StructFieldRow {
  field: string;
  index: number;
  offset: number;
  size: number;
  padBefore: number;
}

export interface StructLayoutResult {
  rows: StructFieldRow[];
  tailPad: number;
  totalSize: number;
  maxAlign: number;
  paddingBytes: number;
}

export function computeStructLayout(fields: string[], abi: AbiModel = 'LP64'): StructLayoutResult {
  let offset = 0;
  let maxAlign = 1;
  let paddingBytes = 0;
  const rows: StructFieldRow[] = [];

  fields.forEach((typeName, index) => {
    const spec = C_TYPES.find((t) => t.name === typeName) || C_TYPES[2];
    const sz = spec.size[abi];
    const al = spec.align[abi];
    maxAlign = Math.max(maxAlign, al);
    const rem = offset % al;
    const padBefore = rem === 0 ? 0 : al - rem;
    paddingBytes += padBefore;
    offset += padBefore;
    rows.push({ field: typeName, index, offset, size: sz, padBefore });
    offset += sz;
  });

  const tailRem = offset % maxAlign;
  const tailPad = tailRem === 0 ? 0 : maxAlign - tailRem;
  paddingBytes += tailPad;
  const totalSize = offset + tailPad;

  return { rows, tailPad, totalSize, maxAlign, paddingBytes };
}

export interface MemorySlot {
  region: 'stack' | 'heap';
  frame?: string;
  address: string;
  bytes: number;
  label: string;
  type: string;
  value: string;
  pointsTo?: string;
  targetAddress?: string;
  freed?: boolean;
  leaked?: boolean;
  dangling?: boolean;
  padding?: boolean;
  highlighted?: boolean;
}

export interface UbWarning {
  severity: 'ub' | 'leak' | 'caution';
  code: string;
  detail: string;
}

export interface LabStep {
  line: number;
  note: string;
  leakedBytes: number;
  liveHeapBytes: number;
  ubWarning?: UbWarning;
  slots: MemorySlot[];
}

export interface LabScenario {
  id: string;
  title: string;
  shortTitle: string;
  tag: string;
  summary: string;
  code: string[];
  steps: LabStep[];
}

export const MEMORY_SCENARIOS: LabScenario[] = [
  {
    id: 'stack-frames',
    title: 'Stack Frames & Locals',
    shortTitle: 'Stack Frames',
    tag: 'SCENARIO 1 · STACK',
    summary:
      'Watch `main()` call `scale(int n)` — a new stack frame pushes downward (high → low addresses) and vanishes instantly on `return`.',
    code: [
      'int base = 12; // main()',
      'int out = scale(base); // push frame',
      '  int tmp = n * 2; // inside scale()',
      '  return tmp + 1;  // pop frame',
      '// back in main(): out == 25',
    ],
    steps: [
      {
        line: 0,
        note: '`main()` allocates `base` (4 bytes) on its stack frame at `0x7ffd101c`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd101c', bytes: 4, label: 'base', type: 'int (4B)', value: '12', highlighted: true },
        ],
      },
      {
        line: 1,
        note: 'Calling `scale(base)` pushes a new stack frame below `main()` with parameter copy `n = 12`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd101c', bytes: 4, label: 'base', type: 'int (4B)', value: '12' },
          { region: 'stack', frame: 'scale()', address: '0x7ffd0ff8', bytes: 4, label: 'n (param)', type: 'int (4B)', value: '12', highlighted: true },
        ],
      },
      {
        line: 2,
        note: 'Inside `scale()`, local variable `tmp` lives at `0x7ffd0ff4` (stack grows toward lower addresses).',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd101c', bytes: 4, label: 'base', type: 'int (4B)', value: '12' },
          { region: 'stack', frame: 'scale()', address: '0x7ffd0ff8', bytes: 4, label: 'n (param)', type: 'int (4B)', value: '12' },
          { region: 'stack', frame: 'scale()', address: '0x7ffd0ff4', bytes: 4, label: 'tmp', type: 'int (4B)', value: '24', highlighted: true },
        ],
      },
      {
        line: 3,
        note: '`return tmp + 1` copies `25` into a CPU register (`rax`) and pops `scale()` off the stack — returning `&tmp` would be UB!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        ubWarning: {
          severity: 'caution',
          code: 'LIFETIME',
          detail: 'Never return `&tmp`: `scale()` stack addresses become invalid immediately upon return.',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd101c', bytes: 4, label: 'base', type: 'int (4B)', value: '12' },
          { region: 'stack', frame: 'scale()', address: '0x7ffd0ff8', bytes: 4, label: 'n (popped)', type: 'int (4B)', value: '12', freed: true },
          { region: 'stack', frame: 'scale()', address: '0x7ffd0ff4', bytes: 4, label: 'tmp (popped)', type: 'int (4B)', value: '24', freed: true },
        ],
      },
      {
        line: 4,
        note: 'Back in `main()`: `out` receives `25` cleanly on `main()`\'s frame at `0x7ffd1018`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd101c', bytes: 4, label: 'base', type: 'int (4B)', value: '12' },
          { region: 'stack', frame: 'main()', address: '0x7ffd1018', bytes: 4, label: 'out', type: 'int (4B)', value: '25', highlighted: true },
        ],
      },
    ],
  },
  {
    id: 'pointer-arithmetic',
    title: 'Pointer Arithmetic p+1',
    shortTitle: 'Pointer p+1',
    tag: 'SCENARIO 2 · STRIDE',
    summary:
      'See why `p + 1` adds `1 * sizeof(int) = +4 bytes` (not +1 byte), advancing directly from `arr[0]` to `arr[1]`.',
    code: [
      'int arr[3] = {10, 20, 30};',
      'int *p = arr; // &arr[0]',
      'p = p + 1;    // +4 bytes!',
      '*p = 99;      // mutates arr[1]',
      'int *end = arr + 3; // one-past-end',
    ],
    steps: [
      {
        line: 0,
        note: 'Contiguous 12-byte array on stack: `arr[0]` at `0x7ffd2000`, `arr[1]` at `+4`, `arr[2]` at `+8`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd2000', bytes: 4, label: 'arr[0]', type: 'int (4B)', value: '10', highlighted: true },
          { region: 'stack', frame: 'main()', address: '0x7ffd2004', bytes: 4, label: 'arr[1]', type: 'int (4B)', value: '20', highlighted: true },
          { region: 'stack', frame: 'main()', address: '0x7ffd2008', bytes: 4, label: 'arr[2]', type: 'int (4B)', value: '30', highlighted: true },
        ],
      },
      {
        line: 1,
        note: 'Array `arr` decays to `&arr[0]`. 8-byte pointer `p` now targets `0x7ffd2000`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd2000', bytes: 4, label: 'arr[0]', type: 'int (4B)', value: '10' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2004', bytes: 4, label: 'arr[1]', type: 'int (4B)', value: '20' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2008', bytes: 4, label: 'arr[2]', type: 'int (4B)', value: '30' },
          { region: 'stack', frame: 'main()', address: '0x7ffd1ff8', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x7ffd2000', pointsTo: 'arr[0]', targetAddress: '0x7ffd2000', highlighted: true },
        ],
      },
      {
        line: 2,
        note: '`p + 1` scales by `sizeof(int) = 4`: `0x7ffd2000 + 4 = 0x7ffd2004`, landing cleanly on `arr[1]`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd2000', bytes: 4, label: 'arr[0]', type: 'int (4B)', value: '10' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2004', bytes: 4, label: 'arr[1]', type: 'int (4B)', value: '20', highlighted: true },
          { region: 'stack', frame: 'main()', address: '0x7ffd2008', bytes: 4, label: 'arr[2]', type: 'int (4B)', value: '30' },
          { region: 'stack', frame: 'main()', address: '0x7ffd1ff8', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x7ffd2004', pointsTo: 'arr[1]', targetAddress: '0x7ffd2004', highlighted: true },
        ],
      },
      {
        line: 3,
        note: '`*p = 99` writes 4 bytes to `0x7ffd2004`, mutating `arr[1]` in place from `20` to `99`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd2000', bytes: 4, label: 'arr[0]', type: 'int (4B)', value: '10' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2004', bytes: 4, label: 'arr[1]', type: 'int (4B)', value: '99', highlighted: true },
          { region: 'stack', frame: 'main()', address: '0x7ffd2008', bytes: 4, label: 'arr[2]', type: 'int (4B)', value: '30' },
          { region: 'stack', frame: 'main()', address: '0x7ffd1ff8', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x7ffd2004', pointsTo: 'arr[1]', targetAddress: '0x7ffd2004' },
        ],
      },
      {
        line: 4,
        note: 'Forming `arr + 3` (`0x7ffd200c`, one-past-end) is valid for comparison, but dereferencing `*end` is Undefined Behavior!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        ubWarning: {
          severity: 'caution',
          code: 'BOUNDS',
          detail: 'C11 §6.5.6: One-past-the-end pointer `arr + 3` may be compared, NEVER dereferenced.',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd2000', bytes: 4, label: 'arr[0]', type: 'int (4B)', value: '10' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2004', bytes: 4, label: 'arr[1]', type: 'int (4B)', value: '99' },
          { region: 'stack', frame: 'main()', address: '0x7ffd2008', bytes: 4, label: 'arr[2]', type: 'int (4B)', value: '30' },
          { region: 'stack', frame: 'main()', address: '0x7ffd1ff0', bytes: 8, label: 'end', type: 'int * (sentinel)', value: '0x7ffd200c', pointsTo: 'past-end', highlighted: true },
        ],
      },
    ],
  },
  {
    id: 'malloc-free',
    title: 'malloc / free Lifecycle',
    shortTitle: 'malloc / free',
    tag: 'SCENARIO 3 · HEAP',
    summary:
      'Trace manual heap ownership from `malloc` allocation through NULL-check, writes, `free()`, and `buf = NULL`.',
    code: [
      'int *buf = malloc(2 * sizeof(*buf));',
      'if (!buf) return 1;',
      'buf[0] = 7; buf[1] = 14;',
      'free(buf);',
      'buf = NULL;',
    ],
    steps: [
      {
        line: 0,
        note: '`malloc(8)` reserves 8 uninitialized bytes on the heap at `0x55a01000`. Reading before writing is UB!',
        leakedBytes: 0,
        liveHeapBytes: 8,
        ubWarning: {
          severity: 'caution',
          code: 'UNINIT',
          detail: '`malloc` returns indeterminate bytes — initialize before reading (or use `calloc`).',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd3000', bytes: 8, label: 'buf', type: 'int * (8B)', value: '0x55a01000', pointsTo: 'heap[0..1]', targetAddress: '0x55a01000', highlighted: true },
          { region: 'heap', address: '0x55a01000', bytes: 4, label: 'buf[0]', type: 'int (4B)', value: '0x?? (uninit)', highlighted: true },
          { region: 'heap', address: '0x55a01004', bytes: 4, label: 'buf[1]', type: 'int (4B)', value: '0x?? (uninit)', highlighted: true },
        ],
      },
      {
        line: 1,
        note: 'Always check `if (!buf)` before dereferencing: `malloc` returns `NULL` on out-of-memory.',
        leakedBytes: 0,
        liveHeapBytes: 8,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd3000', bytes: 8, label: 'buf', type: 'int * (non-NULL)', value: '0x55a01000', pointsTo: 'heap[0..1]', targetAddress: '0x55a01000', highlighted: true },
          { region: 'heap', address: '0x55a01000', bytes: 4, label: 'buf[0]', type: 'int (4B)', value: '0x?? (uninit)' },
          { region: 'heap', address: '0x55a01004', bytes: 4, label: 'buf[1]', type: 'int (4B)', value: '0x?? (uninit)' },
        ],
      },
      {
        line: 2,
        note: 'Writes `7` and `14` into heap slots `0x55a01000` and `0x55a01004`. Memory is now fully initialized.',
        leakedBytes: 0,
        liveHeapBytes: 8,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd3000', bytes: 8, label: 'buf', type: 'int * (8B)', value: '0x55a01000', pointsTo: 'heap[0..1]', targetAddress: '0x55a01000' },
          { region: 'heap', address: '0x55a01000', bytes: 4, label: 'buf[0]', type: 'int (4B)', value: '7', highlighted: true },
          { region: 'heap', address: '0x55a01004', bytes: 4, label: 'buf[1]', type: 'int (4B)', value: '14', highlighted: true },
        ],
      },
      {
        line: 3,
        note: '`free(buf)` returns all 8 bytes to the heap allocator. `buf` still stores `0x55a01000` (temporarily dangling!).',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd3000', bytes: 8, label: 'buf', type: 'int * (dangling)', value: '0x55a01000', dangling: true, highlighted: true },
          { region: 'heap', address: '0x55a01000', bytes: 4, label: 'buf[0]', type: 'freed', value: '—', freed: true },
          { region: 'heap', address: '0x55a01004', bytes: 4, label: 'buf[1]', type: 'freed', value: '—', freed: true },
        ],
      },
      {
        line: 4,
        note: '`buf = NULL` disarms the pointer (`free(NULL)` is a guaranteed C11 no-op). 0 bytes leaked.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd3000', bytes: 8, label: 'buf', type: 'int * (safe NULL)', value: '0x0 (NULL)', highlighted: true },
          { region: 'heap', address: '0x55a01000', bytes: 4, label: 'buf[0]', type: 'freed', value: '—', freed: true },
          { region: 'heap', address: '0x55a01004', bytes: 4, label: 'buf[1]', type: 'freed', value: '—', freed: true },
        ],
      },
    ],
  },
  {
    id: 'memory-leak',
    title: 'Memory Leak vs Clean Free',
    shortTitle: 'Leak vs Free',
    tag: 'SCENARIO 4 · LEAK',
    summary:
      'Overwriting a pointer before calling `free()` orphans a live heap allocation forever — impossible to reclaim until exit.',
    code: [
      'int *p = malloc(16); // Block A',
      'p[0] = 42;',
      'p = malloc(16);      // BUG! Overwrites p',
      'free(p);             // Only frees Block B',
      '// Fix: free(p) BEFORE reassigning!',
    ],
    steps: [
      {
        line: 0,
        note: 'Allocates 16 bytes for Block A at `0x55a02000`. `p` is the sole owner of this address.',
        leakedBytes: 0,
        liveHeapBytes: 16,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd4000', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x55a02000', pointsTo: 'Block A', targetAddress: '0x55a02000', highlighted: true },
          { region: 'heap', address: '0x55a02000', bytes: 16, label: 'Block A [0..3]', type: 'int[4] (16B)', value: 'uninit', highlighted: true },
        ],
      },
      {
        line: 1,
        note: 'Writes `42` into `Block A`. Still reachable through `p`.',
        leakedBytes: 0,
        liveHeapBytes: 16,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd4000', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x55a02000', pointsTo: 'Block A', targetAddress: '0x55a02000' },
          { region: 'heap', address: '0x55a02000', bytes: 16, label: 'Block A [0..3]', type: 'int[4] (16B)', value: '{42, ?, ?, ?}', highlighted: true },
        ],
      },
      {
        line: 2,
        note: 'BUG: Reassigning `p = malloc(16)` loses the last pointer to `0x55a02000`. Block A is now an unreachable 16-byte leak!',
        leakedBytes: 16,
        liveHeapBytes: 32,
        ubWarning: {
          severity: 'leak',
          code: 'MEMORY LEAK (16B)',
          detail: 'Block A at 0x55a02000 has 0 references remaining. AddressSanitizer/Valgrind reports "definitely lost: 16 bytes".',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd4000', bytes: 8, label: 'p', type: 'int * (8B)', value: '0x55a02020', pointsTo: 'Block B', targetAddress: '0x55a02020', highlighted: true },
          { region: 'heap', address: '0x55a02000', bytes: 16, label: 'Block A (ORPHAN)', type: 'int[4] (LEAKED)', value: '{42, ?, ?, ?}', leaked: true },
          { region: 'heap', address: '0x55a02020', bytes: 16, label: 'Block B [0..3]', type: 'int[4] (16B)', value: 'uninit', highlighted: true },
        ],
      },
      {
        line: 3,
        note: '`free(p)` releases Block B (`0x55a02020`), but Block A (`0x55a02000`) stays leaked in RAM for the rest of the process lifetime.',
        leakedBytes: 16,
        liveHeapBytes: 16,
        ubWarning: {
          severity: 'leak',
          code: 'MEMORY LEAK (16B)',
          detail: 'Only Block B was freed. Always call `free(p)` (or `realloc`) before overwriting an owning pointer.',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd4000', bytes: 8, label: 'p', type: 'int * (dangling)', value: '0x55a02020', dangling: true },
          { region: 'heap', address: '0x55a02000', bytes: 16, label: 'Block A (ORPHAN)', type: 'int[4] (LEAKED)', value: '{42, ?, ?, ?}', leaked: true },
          { region: 'heap', address: '0x55a02020', bytes: 16, label: 'Block B', type: 'freed', value: '—', freed: true },
        ],
      },
      {
        line: 4,
        note: 'Clean pattern: `free(p)` before the second `malloc`, then `free(p); p = NULL;` at teardown → 0 bytes leaked!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd4000', bytes: 8, label: 'p', type: 'int * (NULL)', value: '0x0 (NULL)', highlighted: true },
          { region: 'heap', address: '0x55a02000', bytes: 16, label: 'Block A', type: 'freed cleanly', value: '—', freed: true },
          { region: 'heap', address: '0x55a02020', bytes: 16, label: 'Block B', type: 'freed cleanly', value: '—', freed: true },
        ],
      },
    ],
  },
  {
    id: 'dangling-uaf',
    title: 'Dangling Pointer / UAF',
    shortTitle: 'Dangling / UAF',
    tag: 'SCENARIO 5 · UB HAZARD',
    summary:
      'Dereferencing a pointer after `free()` triggers Use-After-Free (Undefined Behavior) — the root cause of critical CVEs.',
    code: [
      'int *node = malloc(sizeof(int));',
      '*node = 55;',
      'free(node);     // memory returned',
      '*node = 99;     // UB: Use-After-Free!',
      'node = NULL;    // Defensive pattern',
    ],
    steps: [
      {
        line: 0,
        note: 'Allocates 4 bytes on the heap at `0x55a05000`, pointed to by `node`.',
        leakedBytes: 0,
        liveHeapBytes: 4,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd5000', bytes: 8, label: 'node', type: 'int * (8B)', value: '0x55a05000', pointsTo: '*node', targetAddress: '0x55a05000', highlighted: true },
          { region: 'heap', address: '0x55a05000', bytes: 4, label: '*node', type: 'int (4B)', value: 'uninit', highlighted: true },
        ],
      },
      {
        line: 1,
        note: 'Writes `55` cleanly into the live heap object at `0x55a05000`.',
        leakedBytes: 0,
        liveHeapBytes: 4,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd5000', bytes: 8, label: 'node', type: 'int * (8B)', value: '0x55a05000', pointsTo: '*node', targetAddress: '0x55a05000' },
          { region: 'heap', address: '0x55a05000', bytes: 4, label: '*node', type: 'int (4B)', value: '55', highlighted: true },
        ],
      },
      {
        line: 2,
        note: '`free(node)` ends the heap object\'s lifetime. `node` STILL holds `0x55a05000` — it is now a DANGLING pointer!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        ubWarning: {
          severity: 'caution',
          code: 'DANGLING PTR',
          detail: '`node` points to freed address 0x55a05000. Any dereference or second `free(node)` is UB.',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd5000', bytes: 8, label: 'node', type: 'int * (DANGLING)', value: '0x55a05000', pointsTo: 'FREED!', targetAddress: '0x55a05000', dangling: true, highlighted: true },
          { region: 'heap', address: '0x55a05000', bytes: 4, label: '*node', type: 'freed (poisoned)', value: '—', freed: true },
        ],
      },
      {
        line: 3,
        note: 'CRITICAL UB: `*node = 99` writes into freed allocator metadata or another object reusing `0x55a05000`!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        ubWarning: {
          severity: 'ub',
          code: 'UB · USE-AFTER-FREE (C11 §6.2.4)',
          detail: 'Heap-use-after-free corrupts allocator freelists or hijacks control flow. Catch instantly with `-fsanitize=address`.',
        },
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd5000', bytes: 8, label: 'node', type: 'int * (UAF WRITE!)', value: '0x55a05000', pointsTo: 'CORRUPTED!', targetAddress: '0x55a05000', dangling: true, highlighted: true },
          { region: 'heap', address: '0x55a05000', bytes: 4, label: '*node (FREED)', type: 'HEAP CORRUPT', value: '99 (UB!)', dangling: true, freed: true },
        ],
      },
      {
        line: 4,
        note: 'Fix: immediately set `node = NULL;` right after `free(node);` so accidental reuse fails deterministically instead of silently corrupting heap memory.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'main()', address: '0x7ffd5000', bytes: 8, label: 'node', type: 'int * (NULL)', value: '0x0 (NULL)', highlighted: true },
          { region: 'heap', address: '0x55a05000', bytes: 4, label: '*node', type: 'freed', value: '—', freed: true },
        ],
      },
    ],
  },
  {
    id: 'struct-padding',
    title: 'Struct Alignment & Padding',
    shortTitle: 'Struct Padding',
    tag: 'SCENARIO 6 · ABI LP64',
    summary:
      'See how CPU alignment rules insert 10 invisible padding bytes into `{ char, int, char, double }` (24B) — and how reordering shrinks it to 16B!',
    code: [
      'struct Bad  { char a; int b; char c; double d; };',
      '// offsets: a@0, [pad 1..3], b@4, c@8, [pad 9..15], d@16',
      '// sizeof(struct Bad) == 24 bytes (10B wasted!)',
      'struct Good { double d; int b; char a; char c; };',
      '// sizeof(struct Good) == 16 bytes (2B tail pad only)',
    ],
    steps: [
      {
        line: 0,
        note: '`char a` sits at offset `+0` (1B). Next field `int b` requires 4-byte alignment, forcing 3 padding bytes at `+1..+3`.',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6000 (+0)', bytes: 1, label: 'a', type: 'char (1B)', value: "'K'", highlighted: true },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6001 (+1..3)', bytes: 3, label: '[padding]', type: '3B align hole', value: '0x00 × 3', padding: true },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6004 (+4)', bytes: 4, label: 'b', type: 'int (4B)', value: '1024', highlighted: true },
        ],
      },
      {
        line: 1,
        note: '`char c` lands at `+8`, then `double d` requires 8-byte alignment (`+16`), wasting 7 MORE padding bytes at `+9..+15`!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        ubWarning: {
          severity: 'caution',
          code: 'PADDING (10B)',
          detail: 'Never `memcmp` padded structs: padding bytes hold indeterminate values in C11 (§6.2.6.1).',
        },
        slots: [
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6000 (+0)', bytes: 1, label: 'a', type: 'char (1B)', value: "'K'" },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6001 (+1..3)', bytes: 3, label: '[padding]', type: '3B hole', value: 'indeterminate', padding: true },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6004 (+4)', bytes: 4, label: 'b', type: 'int (4B)', value: '1024' },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6008 (+8)', bytes: 1, label: 'c', type: 'char (1B)', value: "'F'", highlighted: true },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6009 (+9..15)', bytes: 7, label: '[padding]', type: '7B hole', value: 'indeterminate', padding: true, highlighted: true },
          { region: 'stack', frame: 'struct Bad', address: '0x7ffd6010 (+16)', bytes: 8, label: 'd', type: 'double (8B)', value: '3.14', highlighted: true },
        ],
      },
      {
        line: 2,
        note: 'Total `sizeof(struct Bad) = 24 bytes`: only 14 bytes of payload + 10 bytes (41.7%) lost to alignment holes!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'struct Bad (24B)', address: '0x7ffd6000 (+0..15)', bytes: 16, label: 'a + pad(3) + b + c + pad(7)', type: '16B (10B pad)', value: '41.7% waste', padding: true },
          { region: 'stack', frame: 'struct Bad (24B)', address: '0x7ffd6010 (+16..23)', bytes: 8, label: 'd', type: 'double (8B)', value: '3.14' },
        ],
      },
      {
        line: 3,
        note: 'Reorder fields largest-alignment-first (`double`, `int`, `char`, `char`): zero interior padding between fields!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'struct Good', address: '0x7ffd6100 (+0)', bytes: 8, label: 'd', type: 'double (8B)', value: '3.14', highlighted: true },
          { region: 'stack', frame: 'struct Good', address: '0x7ffd6108 (+8)', bytes: 4, label: 'b', type: 'int (4B)', value: '1024', highlighted: true },
          { region: 'stack', frame: 'struct Good', address: '0x7ffd610c (+12)', bytes: 1, label: 'a', type: 'char (1B)', value: "'K'", highlighted: true },
          { region: 'stack', frame: 'struct Good', address: '0x7ffd610d (+13)', bytes: 1, label: 'c', type: 'char (1B)', value: "'F'", highlighted: true },
        ],
      },
      {
        line: 4,
        note: 'Only 2 bytes of tail padding (`+14..+15`) round the struct up to a multiple of `alignof(double) = 8`. `sizeof(struct Good) == 16B` — 33% smaller!',
        leakedBytes: 0,
        liveHeapBytes: 0,
        slots: [
          { region: 'stack', frame: 'struct Good (16B)', address: '0x7ffd6100 (+0)', bytes: 8, label: 'd', type: 'double (8B)', value: '3.14' },
          { region: 'stack', frame: 'struct Good (16B)', address: '0x7ffd6108 (+8)', bytes: 4, label: 'b', type: 'int (4B)', value: '1024' },
          { region: 'stack', frame: 'struct Good (16B)', address: '0x7ffd610c (+12)', bytes: 1, label: 'a', type: 'char (1B)', value: "'K'" },
          { region: 'stack', frame: 'struct Good (16B)', address: '0x7ffd610d (+13)', bytes: 1, label: 'c', type: 'char (1B)', value: "'F'" },
          { region: 'stack', frame: 'struct Good (16B)', address: '0x7ffd610e (+14..15)', bytes: 2, label: '[tail pad]', type: '2B tail align', value: '0x00 × 2', padding: true, highlighted: true },
        ],
      },
    ],
  },
];

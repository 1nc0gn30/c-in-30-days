export interface CDrillCard {
  id: string;
  category: string;
  prompt: string;
  code?: string;
  answer: string;
  snippet?: string;
  gotcha: string;
  choices: string[];
  correctIndex: number;
}

export interface CCheatSheetItem {
  id: string;
  category: string;
  title: string;
  syntax: string;
  description: string;
  tags: string[];
}

export interface Sm2CardState {
  box: number;
  reps: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: number;
  lapses: number;
}

export interface CDrillState {
  cards: Record<string, Sm2CardState>;
  totalReviewed: number;
  totalCorrect: number;
  drillXp: number;
  sessionStreak: number;
  bestSessionStreak: number;
}

export const C_DRILL_STORAGE_KEY = 'cIn30DaysCommuteDrill_v1';

export const DEFAULT_C_DRILL_STATE: CDrillState = {
  cards: {},
  totalReviewed: 0,
  totalCorrect: 0,
  drillXp: 0,
  sessionStreak: 0,
  bestSessionStreak: 0,
};

export function loadCDrillState(): CDrillState {
  if (typeof window === 'undefined') return DEFAULT_C_DRILL_STATE;
  try {
    const raw = localStorage.getItem(C_DRILL_STORAGE_KEY);
    if (!raw) return DEFAULT_C_DRILL_STATE;
    const parsed = JSON.parse(raw) as Partial<CDrillState>;
    return {
      cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : {},
      totalReviewed: Number(parsed.totalReviewed) || 0,
      totalCorrect: Number(parsed.totalCorrect) || 0,
      drillXp: Number(parsed.drillXp) || 0,
      sessionStreak: Number(parsed.sessionStreak) || 0,
      bestSessionStreak: Number(parsed.bestSessionStreak) || 0,
    };
  } catch {
    return DEFAULT_C_DRILL_STATE;
  }
}

export function saveCDrillState(state: CDrillState): void {
  try {
    localStorage.setItem(C_DRILL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export type ReviewRating = 'again' | 'good' | 'easy';

export function applyCSm2Review(
  prev: CDrillState,
  cardId: string,
  rating: ReviewRating,
  now = Date.now()
): { next: CDrillState; xpDelta: number } {
  const existing: Sm2CardState = prev.cards[cardId] ?? {
    box: 1,
    reps: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    nextReviewAt: 0,
    lapses: 0,
  };

  const dayMs = 86_400_000;
  let nextCard: Sm2CardState;
  let xpDelta = 5;
  let isCorrect = false;

  if (rating === 'again') {
    nextCard = {
      box: 1,
      reps: 0,
      intervalDays: 0,
      easeFactor: Math.max(1.3, Number((existing.easeFactor - 0.2).toFixed(2))),
      nextReviewAt: now + 60_000,
      lapses: existing.lapses + 1,
    };
  } else if (rating === 'good') {
    isCorrect = true;
    xpDelta = 15;
    const reps = existing.reps + 1;
    const intervalDays =
      reps === 1 ? 1 : reps === 2 ? 3 : Math.max(4, Math.round(existing.intervalDays * existing.easeFactor));
    nextCard = {
      box: Math.min(5, existing.box + 1),
      reps,
      intervalDays,
      easeFactor: existing.easeFactor,
      nextReviewAt: now + intervalDays * dayMs,
      lapses: existing.lapses,
    };
  } else {
    isCorrect = true;
    xpDelta = 25;
    const reps = existing.reps + 1;
    const ef = Math.min(3.0, Number((existing.easeFactor + 0.15).toFixed(2)));
    const intervalDays =
      reps === 1 ? 4 : reps === 2 ? 8 : Math.max(10, Math.round(existing.intervalDays * ef * 1.25));
    nextCard = {
      box: Math.min(5, existing.box + 2),
      reps,
      intervalDays,
      easeFactor: ef,
      nextReviewAt: now + intervalDays * dayMs,
      lapses: existing.lapses,
    };
  }

  const nextStreak = isCorrect ? prev.sessionStreak + 1 : 0;

  return {
    xpDelta,
    next: {
      cards: { ...prev.cards, [cardId]: nextCard },
      totalReviewed: prev.totalReviewed + 1,
      totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
      drillXp: prev.drillXp + xpDelta,
      sessionStreak: nextStreak,
      bestSessionStreak: Math.max(prev.bestSessionStreak, nextStreak),
    },
  };
}

export function getDueCCards(
  deck: CDrillCard[],
  state: CDrillState,
  now = Date.now()
): CDrillCard[] {
  return deck.filter((c) => {
    const meta = state.cards[c.id];
    return !meta || meta.nextReviewAt <= now;
  });
}

export const C_DRILL_CARDS: CDrillCard[] = [
  {
    id: 'c-ptr-arith',
    category: 'Pointers',
    prompt: 'If `int *p = arr;` (where `sizeof(int) == 4`) and `p` holds address `0x1000`, what address is `p + 3`?',
    code: 'int arr[5] = {10, 20, 30, 40, 50};\nint *p = arr;\n// p + 3 == ?',
    answer: '`0x100C` (12 bytes ahead) — pointer arithmetic scales automatically by `sizeof(*p)` (`3 * 4 = 12`).',
    snippet: 'int val = *(p + 3);  // identical to p[3] and arr[3]',
    gotcha: 'Subtracting two pointers into the same array returns `ptrdiff_t` in ELEMENTS, not bytes.',
    choices: ['0x100C (+12 bytes)', '0x1003 (+3 bytes)', '0x1004 (+4 bytes)', 'Undefined behavior'],
    correctIndex: 0,
  },
  {
    id: 'c-array-decay',
    category: 'Pointers',
    prompt: 'Why does `sizeof(arr) / sizeof(arr[0])` fail inside `void f(int arr[])`?',
    code: 'void f(int arr[]) {\n    size_t n = sizeof(arr) / sizeof(arr[0]); // BUG!\n}',
    answer: 'Array function parameters **decay** to `int *`, so `sizeof(arr)` is pointer size (8 bytes on 64-bit), NOT the array’s byte length.',
    snippet: 'void f(const int *arr, size_t len) { /* pass len explicitly */ }',
    gotcha: 'Always pass `(ptr, size_t len)` pairs to C functions operating on arrays.',
    choices: [
      'Array parameter decays to a pointer, so `sizeof(arr)` returns pointer size (8 bytes)',
      '`sizeof` cannot run inside non-main functions',
      'Division by `sizeof(arr[0])` overflows `size_t`',
      'C arrays always store their length at index `-1`',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-const-ptr',
    category: 'Pointers',
    prompt: 'What is the difference between `const int *p` and `int * const p`?',
    code: 'const int *p1;   // read right-to-left\nint * const p2;',
    answer: '`const int *p` is a mutable pointer to a **const int** (can’t modify `*p`); `int * const p` is a **const pointer** to a mutable int (can’t reassign `p`).',
    snippet: 'const int * const p3 = &x; // neither pointer nor target can change',
    gotcha: 'Read C declarations right-to-left around the `*`!',
    choices: [
      '`const int *p` protects `*p`; `int * const p` freezes the pointer address `p`',
      'They are identical synonyms in C11',
      '`int * const p` makes both the pointer and target immutable',
      '`const int *p` places `p` in heap memory',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-dangling-stack',
    category: 'Memory',
    prompt: 'Why is returning `&local` from a function severe Undefined Behavior?',
    code: 'int *bad(void) {\n    int x = 42;\n    return &x;  // BUG!\n}',
    answer: '`x` lives in `bad()`’s stack frame, which is invalidated the instant `bad()` returns — leaving a dangling pointer.',
    snippet: 'int *good(void) {\n    int *p = malloc(sizeof *p);\n    if (p) *p = 42;\n    return p;\n}',
    gotcha: 'Return by value, write into a caller-provided out-pointer, or heap-allocate with `malloc`.',
    choices: [
      'The stack frame is reclaimed on return, making the returned pointer dangling (UB)',
      'Local `int` variables do not have memory addresses',
      'The compiler automatically moves `x` to the heap',
      'It causes a compile-time linker error',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-malloc-calloc',
    category: 'Memory',
    prompt: 'What is the difference between `malloc(n * sizeof *p)` and `calloc(n, sizeof *p)`?',
    answer: '`malloc` leaves memory **uninitialized** (garbage bytes); `calloc` zero-initializes all bytes AND guards against `n * size` integer overflow.',
    snippet: 'int *arr = calloc(count, sizeof *arr);\nif (!arr) { perror("calloc"); return 1; }',
    gotcha: 'In C (unlike C++), do NOT cast the `void *` return of `malloc`/`calloc`.',
    choices: [
      '`calloc` zero-fills memory and checks multiplication overflow; `malloc` leaves garbage',
      '`malloc` allocates on the stack; `calloc` allocates on the heap',
      '`calloc` frees itself automatically at function exit',
      '`malloc` zeroes memory; `calloc` leaves garbage',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-realloc-leak',
    category: 'Memory',
    prompt: 'Why is `ptr = realloc(ptr, new_size);` a classic memory-leak bug?',
    code: 'void *tmp = realloc(ptr, new_size);\nif (!tmp) { /* ptr is still valid! */ }\nptr = tmp;',
    answer: 'If `realloc` fails, it returns `NULL` WITHOUT freeing the original `ptr` — overwriting `ptr` directly leaks the old block forever!',
    snippet: 'int *tmp = realloc(buf, cap * 2 * sizeof *buf);\nif (!tmp) { free(buf); return NULL; }\nbuf = tmp;',
    gotcha: 'Always assign `realloc` to a temporary pointer first and check for `NULL`.',
    choices: [
      'On failure `realloc` returns `NULL` without freeing old `ptr`, overwriting and leaking it',
      '`realloc` always frees `ptr` before allocating',
      '`realloc` only works on `calloc` pointers',
      '`realloc` cannot shrink an allocation',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-double-free',
    category: 'Memory',
    prompt: 'What happens if you call `free(NULL)` vs calling `free(p)` twice on the same non-NULL pointer?',
    answer: '`free(NULL)` is guaranteed by the C standard to be a safe **no-op**; double-freeing a non-NULL pointer corrupts the allocator heap (UB / security vuln).',
    snippet: 'free(p);\np = NULL;  // defensive nulling prevents accidental double-free',
    gotcha: 'Setting `p = NULL;` right after `free(p)` neutralizes dangling & double-free bugs.',
    choices: [
      '`free(NULL)` is a safe no-op; double `free(p)` is Undefined Behavior / heap corruption',
      '`free(NULL)` crashes with SIGSEGV immediately',
      'Both are safe no-ops in C11',
      'Double `free(p)` frees the next block on the heap safely',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-memcpy-memmove',
    category: 'Memory',
    prompt: 'When MUST you use `memmove()` instead of `memcpy()`?',
    code: 'memmove(buf + 2, buf, 10);  // overlapping shift',
    answer: 'Whenever source and destination memory regions **overlap** — `memcpy` has `restrict` parameters, so overlapping copies are Undefined Behavior.',
    snippet: 'memmove(dst, src, n);  // safe even if src and dst overlap',
    gotcha: 'Use `memcpy` only when buffers are provably disjoint.',
    choices: [
      'Whenever source and destination buffers may overlap',
      'Whenever copying structs containing floats',
      'Only when copying more than 4 KB',
      'Whenever copying null-terminated C strings',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-fmt-size-t',
    category: 'Format Specifiers',
    prompt: 'Which `printf` format specifier is strictly portable for `size_t` (the return type of `sizeof` and `strlen`)?',
    code: 'printf("len = %zu\\n", sizeof(int));',
    answer: '`%zu` (unsigned `size_t`) — using `%d` or `%lu` triggers warnings or UB across 32-bit/64-bit platforms.',
    snippet: 'printf("bytes=%zu, diff=%td, ptr=%p\\n", n, p2 - p1, (void *)p1);',
    gotcha: 'Use `%td` for `ptrdiff_t` and cast pointers to `(void *)` for `%p`!',
    choices: ['%zu', '%d', '%s', '%lf'],
    correctIndex: 0,
  },
  {
    id: 'c-fmt-int64',
    category: 'Format Specifiers',
    prompt: 'How do you portably print a `uint64_t` across Linux LP64 (`%lu`) and Windows LLP64 (`%llu`)?',
    code: '#include <inttypes.h>\nprintf("%" PRIu64 "\\n", val);',
    answer: 'Include `<inttypes.h>` and splice the macro `PRIu64` (or `PRId64` / `PRIx64`) into the format string.',
    snippet: '#include <inttypes.h>\nprintf("id=%" PRIu64 " hex=0x%" PRIx64 "\\n", id, id);',
    gotcha: 'Fixed-width types come from `<stdint.h>`; their print macros live in `<inttypes.h>`.',
    choices: [
      'Use `PRIu64` from `<inttypes.h>`: `printf("%" PRIu64, x)`',
      'Always use `%ld` everywhere',
      'Cast to `float` and print `%f`',
      'Use `%64u` in C11',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-scanf-width',
    category: 'Format Specifiers',
    prompt: 'Why is `scanf("%s", buf)` dangerous on `char buf[32]`, and how do you bound it?',
    code: 'char buf[32];\nif (scanf("%31s", buf) == 1) { ... }',
    answer: 'Unbounded `%s` causes classic stack buffer overflow! Always specify max width `N - 1` (`%31s`) leaving 1 byte for `\\0`, or prefer `fgets()`.',
    snippet: 'if (fgets(buf, sizeof buf, stdin)) { buf[strcspn(buf, "\\n")] = \'\\0\'; }',
    gotcha: '`fgets` + `strcspn` is far safer and cleaner than `scanf` for line input.',
    choices: [
      'Unbounded `%s` overflows `buf`; use `%31s` (N-1) or `fgets(buf, sizeof buf, stdin)`',
      '`%s` does not append a null terminator',
      '`scanf` requires `&buf` for char arrays',
      '`%32s` reserves room for `\\0` automatically',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-bit-set-clear',
    category: 'Bitwise',
    prompt: 'How do you **clear** (set to 0) bit `k` of an unsigned integer `flags`?',
    code: 'flags &= ~(1u << k);',
    answer: '`flags &= ~(1u << k);` — shift unsigned `1u` left by `k`, bitwise-invert `~` to create a 0 at bit `k`, and AND it.',
    snippet: 'flags |=  (1u << k);   // set bit k\nflags &= ~(1u << k);   // clear bit k\nflags ^=  (1u << k);   // toggle bit k\nint on = (flags >> k) & 1u;',
    gotcha: 'Always use `1u` (unsigned), NEVER signed `1 << 31` (shifting into sign bit is UB!).',
    choices: [
      'flags &= ~(1u << k);',
      'flags |= ~(1u << k);',
      'flags ^= (1u << k);',
      'flags &= (1u << k);',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-bit-pow2',
    category: 'Bitwise',
    prompt: 'What does `(n > 0) && ((n & (n - 1)) == 0)` test for an unsigned integer `n`?',
    code: 'bool is_pow2 = n && !(n & (n - 1));',
    answer: 'Whether `n` is an exact **power of two** (has exactly one `1` bit set), because `n & (n - 1)` clears the lowest set bit!',
    snippet: 'unsigned clear_lowest = n & (n - 1);',
    gotcha: 'Without the `n > 0` guard, `n = 0` would falsely evaluate `(0 & -1) == 0` as true.',
    choices: [
      'Whether `n` is an exact power of two',
      'Whether `n` is an odd number',
      'Whether all bits of `n` are set',
      'Whether `n` is divisible by 4',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-signed-overflow',
    category: 'UB & Safety',
    prompt: 'How does signed integer overflow differ from unsigned integer overflow in C11?',
    answer: 'Unsigned arithmetic wraps cleanly **modulo 2^N**; signed integer overflow is **Undefined Behavior** (the compiler may optimize away overflow checks!).',
    snippet: '// Safe overflow check BEFORE adding signed ints:\nif (b > 0 && a > INT_MAX - b) { /* overflow! */ }',
    gotcha: 'Compile with `-fsanitize=address,undefined` (`ASan + UBSan`) during dev to catch UB instantly.',
    choices: [
      'Unsigned wraps modulo 2^N; signed overflow is Undefined Behavior',
      'Both wrap cleanly modulo 2^N on all CPUs',
      'Unsigned overflow throws a runtime exception',
      'Signed overflow saturates at `INT_MAX`',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-string-null',
    category: 'Strings',
    prompt: 'What is `sizeof("hello")` vs `strlen("hello")` in C?',
    code: 'char s[] = "hello";\n// sizeof(s) == ?, strlen(s) == ?',
    answer: '`sizeof(s)` is **6** (includes the hidden `\\0` null byte); `strlen(s)` is **5** (counts characters before `\\0`).',
    snippet: 'char *copy = malloc(strlen(s) + 1); // NEVER forget + 1 for \'\\0\'!',
    gotcha: 'Forgetting `+ 1` for the null terminator in `malloc(strlen(s) + 1)` is a #1 heap-overflow bug.',
    choices: [
      'sizeof == 6, strlen == 5',
      'sizeof == 5, strlen == 5',
      'sizeof == 8, strlen == 6',
      'sizeof == 5, strlen == 6',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-strcmp',
    category: 'Strings',
    prompt: 'Why is `if (strcmp(a, b))` a frequent logic inversion bug?',
    code: 'if (strcmp(a, b) == 0) { /* EQUAL! */ }',
    answer: '`strcmp` returns **`0` when strings are EQUAL** (falsy in C!), and non-zero (`< 0` or `> 0`) when they differ.',
    snippet: 'if (strcmp(cmd, "quit") == 0) break;',
    gotcha: 'Always write `== 0` explicitly instead of `!strcmp(...)` for unmistakable intent.',
    choices: [
      '`strcmp` returns `0` for equal strings, which evaluates as false in `if`',
      '`strcmp` returns `1` for equal strings and `0` for different',
      '`strcmp` compares pointer addresses instead of characters',
      '`strcmp` mutates both strings to lowercase',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-struct-padding',
    category: 'Structs & Types',
    prompt: 'Why is `sizeof(struct { char a; int b; char c; })` typically `12` bytes instead of `6`?',
    code: 'struct S1 { char a; int b; char c; }; // 12 bytes\nstruct S2 { int b; char a; char c; }; //  8 bytes',
    answer: 'CPU alignment rules insert **padding bytes** so `int b` starts at a 4-byte boundary and the total struct size is a multiple of its largest alignment.',
    snippet: '// Order fields largest-alignment-first to shrink struct padding!',
    gotcha: 'Never `memcmp` two structs to check equality — uninitialized padding bytes contain random garbage!',
    choices: [
      'Alignment padding aligns `int` to 4-byte boundaries (reordering fields shrinks to 8 bytes)',
      'Every `char` occupies 4 bytes inside structs',
      'C adds a 6-byte vtable header to every struct',
      'Structs always round up to 16-byte chunks',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-static-keyword',
    category: 'Structs & Types',
    prompt: 'What are the TWO distinct meanings of `static` in C (inside a function vs at file scope)?',
    answer: '**Inside a function**: preserves the variable’s value across calls (static storage duration). **At file scope**: restricts symbol visibility to the current `.c` translation unit (internal linkage).',
    snippet: 'static int helper(int x) { /* private to this .c file */ return x + 1; }',
    gotcha: 'Mark internal helper functions `static` to avoid linker symbol collisions.',
    choices: [
      'Inside function: persists across calls; file scope: private to that `.c` file',
      'Inside function: read-only constant; file scope: exported globally',
      'Places the symbol in heap memory in both scopes',
      'Forces the compiler to inline the function',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-macro-parens',
    category: 'UB & Safety',
    prompt: 'What does `#define SQ(x) x * x` expand `SQ(2 + 3)` into?',
    code: '#define SQ(x) x * x\nint r = SQ(2 + 3);  // 2 + 3 * 2 + 3 == 11!',
    answer: '`2 + 3 * 2 + 3 = 11` instead of `25`! Macros do raw token substitution — wrap args AND body `((x) * (x))`, or better yet, use `static inline` functions.',
    snippet: 'static inline int sq(int x) { return x * x; } // type-safe, no double-eval!',
    gotcha: 'Even `((x)*(x))` double-evaluates `SQ(i++)`! Prefer `static inline` functions.',
    choices: ['11 (operator precedence bug)', '25', '36', 'Compile error'],
    correctIndex: 0,
  },
  {
    id: 'c-fn-pointer',
    category: 'Pointers',
    prompt: 'How do you declare a function pointer `op` pointing to a function taking `(int, int)` and returning `int`?',
    code: 'int (*op)(int, int) = add;\nint res = op(3, 4);',
    answer: '`int (*op)(int, int)` — parentheses around `*op` are mandatory; without them, `int *op(int, int)` declares a function returning `int *`!',
    snippet: 'typedef int (*BinaryOp)(int, int);\nint apply(BinaryOp fn, int a, int b) { return fn(a, b); }',
    gotcha: 'Use `typedef` for function pointers (like `qsort` comparators) to keep signatures readable.',
    choices: [
      'int (*op)(int, int)',
      'int *op(int, int)',
      'fn<int(int, int)> op',
      'int &(op)(int, int)',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-short-circuit',
    category: 'UB & Safety',
    prompt: 'Why is `if (p != NULL && p->count > 0)` safe even when `p` is `NULL`?',
    answer: '`&&` **short-circuits** left-to-right: if `p != NULL` is false, `p->count` is NEVER evaluated (zero null dereference).',
    snippet: 'if (p && p->data && p->len > 0) { ... }',
    gotcha: 'Single `&` does NOT short-circuit — accidentally writing `&` instead of `&&` crashes on `NULL`!',
    choices: [
      '`&&` short-circuits, skipping `p->count` whenever `p == NULL`',
      'The `->` operator returns 0 on NULL pointers',
      'C evaluates the right side first and catches SIGSEGV',
      '`NULL` always has `count == 0`',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-int-div',
    category: 'Structs & Types',
    prompt: 'What does `double r = 5 / 2;` store in `r`?',
    code: 'double r = 5 / 2;       // 2.0!\ndouble ok = 5.0 / 2;    // 2.5',
    answer: '`2.0` — both operands are `int`, so integer division produces `2` BEFORE converting to `double`.',
    snippet: 'double ratio = (double)hits / total;',
    gotcha: 'Cast at least one operand to `double` before dividing.',
    choices: ['2.0', '2.5', '3.0', 'Compile warning & error'],
    correctIndex: 0,
  },
  {
    id: 'c-fopen-eof',
    category: 'Strings',
    prompt: 'Why must `int c = getchar();` store its return value in an `int` instead of a `char`?',
    code: 'int c;\nwhile ((c = getchar()) != EOF) { putchar(c); }',
    answer: '`EOF` is `-1`, which must be distinct from all 256 valid `unsigned char` byte values (`0..255`). Storing in `char` confuses byte `0xFF` with `EOF` (or never matches `EOF` if `char` is unsigned).',
    snippet: 'int ch;\nwhile ((ch = fgetc(fp)) != EOF) { ... }',
    gotcha: 'This is a classic C bug on ARM (where `char` is unsigned by default) vs x86 (signed).',
    choices: [
      'Must represent all 256 byte values plus `EOF` (-1) distinctly',
      '`getchar()` returns a 4-byte UTF-32 code point',
      '`char` cannot be compared with `!=`',
      'C11 forbids local `char` variables in `while` conditions',
    ],
    correctIndex: 0,
  },
  {
    id: 'c-gcc-sanitizers',
    category: 'UB & Safety',
    prompt: 'Which GCC/Clang flag combo catches memory leaks, out-of-bounds reads, use-after-free, AND signed overflow at runtime?',
    code: 'gcc -std=c11 -Wall -Wextra -Werror -g -fsanitize=address,undefined main.c -o app',
    answer: '`-fsanitize=address,undefined` (ASan + UBSan) with `-g` debug symbols and `-Wall -Wextra`.',
    snippet: 'gcc -std=c11 -Wall -Wextra -g -fsanitize=address,undefined main.c -o app && ./app',
    gotcha: 'Run every C assignment under ASan+UBSan — it pinpoints the exact offending line immediately.',
    choices: [
      '-fsanitize=address,undefined',
      '-O3 -ffast-math',
      '-static -nostdlib',
      '-fno-warnings -pedantic-off',
    ],
    correctIndex: 0,
  },
];

export const C_CHEAT_SHEET: CCheatSheetItem[] = [
  // Pointers & Arrays
  {
    id: 'ccs-ptr-basics',
    category: 'Pointers',
    title: 'Address-Of, Dereference & Arrow',
    syntax: 'int x = 10, *p = &x;\n*p = 20;            // write through pointer\nnode->next = NULL;  // shorthand for (*node).next',
    description: '`&` takes address; `*` dereferences; `->` accesses struct member via pointer.',
    tags: ['pointer', 'dereference', 'arrow', 'struct'],
  },
  {
    id: 'ccs-const-rules',
    category: 'Pointers',
    title: 'Const Pointer Reading Rule (Right-to-Left)',
    syntax: 'const int *p1;        // pointer to const int\nint * const p2 = &x;  // const pointer to int\nconst int * const p3 = &x; // both const',
    description: 'Read declarations right-to-left around `*` to know what is immutable.',
    tags: ['const', 'pointer', 'immutability'],
  },
  {
    id: 'ccs-array-len',
    category: 'Pointers',
    title: 'Compile-Time Array Count (Non-Decayed Only)',
    syntax: '#define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]))\nint nums[] = {1, 2, 3, 4};\nsize_t n = ARRAY_LEN(nums); // 4',
    description: 'Only valid on true array variables in scope — never on decayed pointer params.',
    tags: ['array', 'sizeof', 'length'],
  },
  {
    id: 'ccs-fn-ptr',
    category: 'Pointers',
    title: 'Function Pointer & `qsort` Comparator',
    syntax: 'int cmp_int(const void *a, const void *b) {\n  int x = *(const int *)a, y = *(const int *)b;\n  return (x > y) - (x < y); // overflow-safe!\n}\nqsort(arr, n, sizeof *arr, cmp_int);',
    description: 'Avoid `return x - y` (can overflow on `INT_MIN`); use `(x > y) - (x < y)`.',
    tags: ['qsort', 'comparator', 'function-pointer'],
  },
  // Dynamic Memory
  {
    id: 'ccs-malloc-pattern',
    category: 'Memory',
    title: 'Idiom: Type-Safe `malloc` / `calloc` + Null Check',
    syntax: 'size_t n = 64;\nint *buf = calloc(n, sizeof *buf);\nif (!buf) { perror("calloc"); return EXIT_FAILURE; }\n/* ... */\nfree(buf); buf = NULL;',
    description: 'Use `sizeof *buf` so refactoring the pointer type never breaks allocation size.',
    tags: ['malloc', 'calloc', 'free', 'heap'],
  },
  {
    id: 'ccs-realloc-safe',
    category: 'Memory',
    title: 'Leak-Safe `realloc` Growth Pattern',
    syntax: 'size_t new_cap = cap ? cap * 2 : 8;\nint *tmp = realloc(arr, new_cap * sizeof *arr);\nif (!tmp) { free(arr); return NULL; }\narr = tmp; cap = new_cap;',
    description: 'Never overwrite the original pointer directly with `realloc` return value.',
    tags: ['realloc', 'dynamic-array', 'vector'],
  },
  {
    id: 'ccs-mem-ops',
    category: 'Memory',
    title: '`memcpy`, `memmove`, `memset`',
    syntax: 'memcpy(dst, src, n * sizeof *dst);  // disjoint only\nmemmove(buf + 1, buf, len);         // overlap-safe\nmemset(buf, 0, sizeof buf);         // zero bytes',
    description: 'All byte counts are in `size_t` bytes (`<string.h>`).',
    tags: ['memcpy', 'memmove', 'memset', 'buffer'],
  },
  {
    id: 'ccs-vla-vs-heap',
    category: 'Memory',
    title: '2D Contiguous Heap Matrix (1 Allocation)',
    syntax: 'double *m = calloc(rows * cols, sizeof *m);\n#define AT(m, r, c, cols) ((m)[(r) * (cols) + (c)])\nAT(m, 2, 3, cols) = 9.5;\nfree(m);',
    description: 'Cache-friendly contiguous 2D matrix with a single `free(m)` call.',
    tags: ['matrix', '2d-array', 'cache', 'heap'],
  },
  // Format Specifiers
  {
    id: 'ccs-fmt-core',
    category: 'Format Specifiers',
    title: 'Core `printf` Integer & Size Specifiers',
    syntax: '%d / %i   signed int        %u   unsigned int\n%ld       long              %lld long long\n%zu       size_t            %td  ptrdiff_t\n%p        (void *) pointer  %%   literal %',
    description: 'Match exact argument types to prevent Undefined Behavior.',
    tags: ['printf', 'format', 'size_t', 'int'],
  },
  {
    id: 'ccs-fmt-hex-float',
    category: 'Format Specifiers',
    title: 'Hex, Octal, Width, Zero-Pad & Float Precision',
    syntax: 'printf("0x%08x\\n", val);   // 8-digit zero-padded hex\nprintf("%#x\\n", val);      // 0x prefix auto\nprintf("%8.2f\\n", pi);     // width 8, 2 decimals\nprintf("%.*s\\n", n, str);  // print at most n chars',
    description: '`%.*s` safely prints non-null-terminated string slices of exact length `n`.',
    tags: ['printf', 'hex', 'float', 'precision', 'slice'],
  },
  {
    id: 'ccs-fmt-stdint',
    category: 'Format Specifiers',
    title: 'Portable Fixed-Width `<inttypes.h>` Macros',
    syntax: '#include <stdint.h>\n#include <inttypes.h>\nuint64_t id = 42;\nprintf("id=%" PRIu64 " hex=0x%" PRIx64 "\\n", id, id);',
    description: 'Works identically across 32-bit, Linux 64-bit, macOS, and Windows.',
    tags: ['stdint', 'inttypes', 'uint64_t', 'portable'],
  },
  {
    id: 'ccs-safe-input',
    category: 'Format Specifiers',
    title: 'Safe Line Input with `fgets` + `strtol`',
    syntax: 'char line[128];\nif (fgets(line, sizeof line, stdin)) {\n  char *end = NULL;\n  long v = strtol(line, &end, 10);\n  if (end != line) printf("parsed=%ld\\n", v);\n}',
    description: 'Preferred over `scanf`/`atoi`: bounded length + real error detection.',
    tags: ['fgets', 'strtol', 'stdin', 'safe'],
  },
  // Bitwise Operations
  {
    id: 'ccs-bit-crud',
    category: 'Bitwise',
    title: 'Set, Clear, Toggle & Test Bit `k`',
    syntax: 'x |=  (1u << k);       // set bit k\nx &= ~(1u << k);       // clear bit k\nx ^=  (1u << k);       // toggle bit k\nint b = (x >> k) & 1u; // read bit k (0 or 1)',
    description: 'Always shift unsigned `1u` (or `1ULL` for 64-bit) to avoid UB.',
    tags: ['bitwise', 'mask', 'flags', 'shift'],
  },
  {
    id: 'ccs-bit-extract',
    category: 'Bitwise',
    title: 'Extract Byte Lanes (RGBA / Network Order)',
    syntax: 'uint8_t r = (rgba >> 24) & 0xFFu;\nuint8_t g = (rgba >> 16) & 0xFFu;\nuint8_t b = (rgba >>  8) & 0xFFu;\nuint8_t a =  rgba        & 0xFFu;',
    description: 'Clean endian-independent bitfield extraction using unsigned shifts.',
    tags: ['bytes', 'rgba', 'mask', 'endian'],
  },
  {
    id: 'ccs-bit-tricks',
    category: 'Bitwise',
    title: 'Power-of-Two & Align-Up Bit Tricks',
    syntax: 'bool is_pow2 = n && !(n & (n - 1));\nsize_t align16 = (sz + 15u) & ~15u; // round up to 16B\nunsigned lsb = x & -x;              // isolate lowest 1-bit',
    description: 'Zero-branch primitives used across allocators and kernels.',
    tags: ['alignment', 'pow2', 'bit-hacks'],
  },
  // Strings & Files
  {
    id: 'ccs-str-safe',
    category: 'Strings & Files',
    title: 'Bounded String Formatting (`snprintf`)',
    syntax: 'char out[64];\nint n = snprintf(out, sizeof out, "%s:%d", host, port);\n// Always null-terminated; truncated if n >= (int)sizeof out',
    description: 'Replaces unsafe `sprintf` / `strcpy` / `strcat` completely.',
    tags: ['snprintf', 'string', 'safe', 'buffer'],
  },
  {
    id: 'ccs-file-io',
    category: 'Strings & Files',
    title: 'Safe Binary / Text File Read & Close',
    syntax: 'FILE *fp = fopen("data.bin", "rb");\nif (!fp) { perror("fopen"); return 1; }\nsize_t n = fread(buf, 1, sizeof buf, fp);\nfclose(fp);',
    description: 'Check `fopen` for `NULL`, check `fread` count, and always `fclose`.',
    tags: ['fopen', 'fread', 'file', 'stdio'],
  },
  // Structs, Preprocessor & Tooling
  {
    id: 'ccs-struct-init',
    category: 'Structs & Tooling',
    title: 'C99/C11 Designated Initializers & Zero-Init',
    syntax: 'typedef struct { int x, y; const char *tag; } Point;\nPoint origin = {0}; // zeroes ALL fields\nPoint p = { .y = 20, .x = 10, .tag = "hero" };',
    description: 'Readable, order-independent struct initialization with zero forgotten fields.',
    tags: ['struct', 'designated', 'typedef', 'c11'],
  },
  {
    id: 'ccs-header-guard',
    category: 'Structs & Tooling',
    title: 'Portable Header Include Guard',
    syntax: '#ifndef MY_MODULE_H\n#define MY_MODULE_H\n/* declarations */\n#endif /* MY_MODULE_H */',
    description: 'Prevents duplicate declaration errors when headers include each other.',
    tags: ['header', 'preprocessor', 'include'],
  },
  {
    id: 'ccs-gcc-flags',
    category: 'Structs & Tooling',
    title: 'Strict C11 Dev Build + Sanitizers',
    syntax: 'gcc -std=c11 -Wall -Wextra -Wpedantic -Werror -g -fsanitize=address,undefined main.c -o app',
    description: 'Turns hidden UB, leaks, and overflows into instant pinpoint stack traces.',
    tags: ['gcc', 'clang', 'asan', 'ubsan', 'flags'],
  },
  {
    id: 'ccs-static-assert',
    category: 'Structs & Tooling',
    title: 'Compile-Time Struct Size Assertion (C11)',
    syntax: '_Static_assert(sizeof(uint32_t) == 4, "32-bit uint required");',
    description: 'Fails compilation immediately if binary protocol/ABI assumptions break.',
    tags: ['c11', 'static_assert', 'abi'],
  },
  {
    id: 'ccs-valgrind',
    category: 'Structs & Tooling',
    title: 'Valgrind Full Leak & Uninitialized Check',
    syntax: 'valgrind --leak-check=full --show-leak-kinds=all --track-origins=yes ./app',
    description: 'Confirms zero leaked bytes and zero uninitialized memory reads.',
    tags: ['valgrind', 'memory', 'leaks', 'debug'],
  },
];

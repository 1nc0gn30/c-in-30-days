import type { DayContent } from '../data/curriculum';

export const DEFAULT_ZOTH_BOT_URL = 'https://zothos.tailb0828c.ts.net:8190';
export const ZOTH_BOT_ENABLED_KEY = 'cIn30DaysZothBotEnabled';
export const ZOTH_BOT_URL_KEY = 'cIn30DaysZothBotUrl';

export interface UserProfile {
  os: string;
  goals: string;
  editors: string;
}

export function isZothBotEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(ZOTH_BOT_ENABLED_KEY) === 'true';
}

export function getZothBotUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_ZOTH_BOT_URL;
  return localStorage.getItem(ZOTH_BOT_URL_KEY)?.trim() || DEFAULT_ZOTH_BOT_URL;
}

interface CErrorRule {
  pattern: RegExp;
  title: string;
  explanation: string;
  fix: string;
}

const C_ERROR_RULES: CErrorRule[] = [
  {
    pattern: /segfault|sigsegv|segmentation fault|null|dereferenc/i,
    title: 'Segmentation Fault / Invalid Dereference',
    explanation:
      'Your program read or wrote memory it does not own — most commonly dereferencing `NULL`, an uninitialized pointer, a freed pointer, or indexing past an array.',
    fix: 'Initialize pointers to `NULL`, check `if (ptr != NULL)` before `*ptr`, verify array bounds `0 <= i < len`, and set `ptr = NULL;` right after `free(ptr)`.',
  },
  {
    pattern: /semicolon|expected ';'/i,
    title: 'Missing Semicolon (`;`)',
    explanation:
      'Every C statement, declaration, and struct definition (`struct Node { ... };`) must terminate with `;`.',
    fix: 'Check the flagged line and the line immediately above it for a missing `;` (note: `#include` and `#define` lines do NOT end with `;`).',
  },
  {
    pattern: /malloc|free|leak|heap|calloc|realloc/i,
    title: 'Heap Allocation & Ownership (`malloc`/`free`)',
    explanation:
      'Every successful `malloc`/`calloc`/`realloc` reserves heap bytes that persist until explicitly released with `free()`.',
    fix: 'Always check `if (!p) return 1;`, size with `n * sizeof(*p)`, call `free(p)` once on every exit path, and null out `p = NULL`.',
  },
  {
    pattern: /printf|scanf|format|%d|%zu|%p|%s|specifier/i,
    title: '`printf` / `scanf` Format Specifiers',
    explanation:
      'C variadic I/O functions trust your format specifiers blindly — mismatching types causes undefined behavior.',
    fix: 'Use `%d` for `int`, `%ld` for `long`, `%zu` for `size_t`/`sizeof`, `%f` for `double`, `%s` for NUL-terminated `char *`, `%p` with `(void *)ptr`, and pass `&var` to `scanf`.',
  },
  {
    pattern: /pointer|arrow|->|\*p|&x|address/i,
    title: 'Pointers (`&`, `*`, `->`)',
    explanation:
      '`&x` takes the memory address of `x`; `*p` dereferences the value stored at address `p`; `p->field` is shorthand for `(*p).field` on struct pointers.',
    fix: 'Read declarations right-to-left: `int *p` is a pointer to `int`; `const int *p` points to read-only `int`; `int * const p` is a constant pointer.',
  },
  {
    pattern: /bitmask|bitwise|<<|>>|&\s*\(|xor|\^/i,
    title: 'Bitwise Operations & Flags',
    explanation:
      'Use unsigned types (`uint32_t`, `1U << n`) for bitmasks to avoid signed-shift undefined behavior.',
    fix: 'Set bit `n`: `x |= (1U << n);` · Clear bit `n`: `x &= ~(1U << n);` · Toggle: `x ^= (1U << n);` · Test: `(x & (1U << n)) != 0`.',
  },
  {
    pattern: /sizeof|padding|align|struct/i,
    title: '`sizeof` & Struct Alignment',
    explanation:
      '`sizeof` evaluates at compile time and returns `size_t` (print with `%zu`). Compilers insert padding bytes in structs to satisfy natural alignment.',
    fix: 'Order struct fields from largest alignment (`double`/`void *`) to smallest (`char`) to minimize padding overhead. Open the **Memory Lab → sizeof & Structs** tab to test layouts interactively!',
  },
  {
    pattern: /string|strcpy|strlen|buffer|null terminator|\\0/i,
    title: 'C Strings & NUL Termination (`\\0`)',
    explanation:
      'C strings are `char` arrays ending in `\\0`. A 5-letter word needs at least 6 bytes of storage.',
    fix: 'Reserve `len + 1` bytes, prefer `snprintf` / `strncpy` + explicit `buf[n - 1] = \'\\0\'`, and never compare strings with `==` (use `strcmp(a, b) == 0`).',
  },
];

export function analyzeCCodeOffline(code: string, day: DayContent): string {
  const issues: string[] = [];
  const observations: string[] = [];

  if (!/#include\s*<stdio\.h>/.test(code) && /\bprintf\s*\(/.test(code)) {
    issues.push('You call `printf(...)` without `#include <stdio.h>` at the top.');
  }
  if (/\bmalloc\s*\(/.test(code) && !/#include\s*<stdlib\.h>/.test(code)) {
    issues.push('You call `malloc(...)` without `#include <stdlib.h>`.');
  }
  if (/\bmalloc\s*\(|\bcalloc\s*\(/.test(code) && !/\bfree\s*\(/.test(code)) {
    issues.push('Heap allocation detected (`malloc`/`calloc`) without a matching `free(...)` — watch out for memory leaks.');
  }
  if (/\bscanf\s*\([^,]+,\s*[a-zA-Z_]\w*\s*\)/.test(code) && !/%s/.test(code)) {
    issues.push('Check your `scanf` call: scalar variables like `int` need the address-of operator `&var`.');
  }
  if (/sizeof\s*\([^)]+\)/.test(code) && /printf\s*\([^)]*%d[^)]*sizeof/.test(code)) {
    issues.push('`sizeof(...)` returns `size_t` — use `%zu` instead of `%d` in `printf` to avoid `-Wformat` warnings.');
  }
  if (/if\s*\(\s*[a-zA-Z_]\w*\s*=\s*[^=]/.test(code)) {
    issues.push('Single `=` inside an `if (...)` condition assigns instead of comparing — did you mean `==`?');
  }
  if (/\bmain\s*\(/.test(code) && !/\breturn\s+0\s*;/.test(code)) {
    observations.push('Include `return 0;` at the end of `main()` for crisp C11 clarity.');
  }

  // Brief walkthrough lines
  const lines = code
    .split('\n')
    .map((l, i) => ({ line: l.trim(), num: i + 1 }))
    .filter((x) => x.line && !x.line.startsWith('//'));

  const highlights: string[] = [];
  for (const { line, num } of lines) {
    if (line.startsWith('#include')) {
      highlights.push(`- **Line ${num}**: Preprocessor includes header \`${line}\`.`);
    } else if (/^int\s+main\s*\(/.test(line)) {
      highlights.push(`- **Line ${num}**: Program entry point \`${line}\`.`);
    } else if (/\bmalloc\s*\(|\bcalloc\s*\(/.test(line)) {
      highlights.push(`- **Line ${num}**: Allocates dynamic memory on the heap (\`${line}\`).`);
    } else if (/\bfree\s*\(/.test(line)) {
      highlights.push(`- **Line ${num}**: Releases heap memory back to the allocator (\`${line}\`).`);
    } else if (/\bprintf\s*\(/.test(line)) {
      highlights.push(`- **Line ${num}**: Formats and writes output to \`stdout\`.`);
    } else if (/^(for|while)\s*\(/.test(line)) {
      highlights.push(`- **Line ${num}**: Iterative loop (\`${line}\`).`);
    } else if (/^struct\s+\w+/.test(line)) {
      highlights.push(`- **Line ${num}**: Declares composite memory layout (\`${line}\`).`);
    }
    if (highlights.length >= 6) break;
  }

  const out: string[] = [`### Offline C11 Analysis · Day ${day.day}: ${day.title}`];
  if (issues.length > 0) {
    out.push('**Diagnostics found:**', ...issues.map((i) => `- ⚠️ ${i}`), '');
  } else {
    out.push('✅ No obvious C11 static red flags detected in your code structure.', '');
  }
  if (highlights.length > 0) {
    out.push('**Code Walkthrough:**', ...highlights, '');
  }
  if (observations.length > 0) {
    out.push('**Tips:**', ...observations.map((o) => `- ${o}`), '');
  }
  out.push(`**Day ${day.day} Hint:** ${day.exercise.hint}`);
  return out.join('\n');
}

export function generateOfflineCTutorReply(
  question: string,
  day: DayContent,
  userCode: string
): string {
  const q = question.trim();
  const lower = q.toLowerCase();

  // 1. Code analysis / walkthrough
  if (/\b(analyze|walkthrough|walk through|review|check my code|explain my code|line by line)\b/i.test(lower)) {
    return analyzeCCodeOffline(userCode, day);
  }

  // 2. Hint / stuck
  if (/\b(hint|stuck|help|how do i|clue)\b/i.test(lower)) {
    return [
      `### Day ${day.day} Hint · ${day.title}`,
      day.exercise.hint,
      '',
      `**Core concepts:** ${day.concepts.map((c) => `\`${c}\``).join(' · ')}`,
      `**Expected stdout:** \`${day.exercise.expectedOutput}\``,
    ].join('\n');
  }

  // 3. Solution / reference
  if (/\b(solution|answer|reference|example)\b/i.test(lower)) {
    return [
      `### C11 Reference Pattern (Day ${day.day})`,
      '```c',
      day.exercise.solutionCode,
      '```',
      `Expected output: \`${day.exercise.expectedOutput}\`. Tap **Reference → Load into Editor** to step through it.`,
    ].join('\n');
  }

  // 4. Error & concept rules
  for (const rule of C_ERROR_RULES) {
    if (rule.pattern.test(q)) {
      return [
        `### ${rule.title}`,
        rule.explanation,
        '',
        `**Fix / Pattern:** ${rule.fix}`,
      ].join('\n');
    }
  }

  // 5. Fallback grounded in current day
  return [
    `### Day ${day.day}: ${day.title}`,
    day.summary,
    '',
    `**Key concepts:** ${day.concepts.map((c) => `\`${c}\``).join(', ')}`,
    `**Exercise Hint:** ${day.exercise.hint}`,
    '',
    '_Running 100% offline with the built-in C11 Rule-Based Tutor. Ask about pointers, `malloc`/`free`, segfaults, bitmasks, `sizeof`, or tap **Analyze My Code**._',
  ].join('\n');
}

export async function askCTutor(
  question: string,
  day: DayContent,
  userCode: string,
  profile?: UserProfile
): Promise<{ reply: string; source: 'offline' | 'zoth-bot'; notice?: string }> {
  if (isZothBotEnabled()) {
    const base = getZothBotUrl().replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const prompt = `You are a concise C11 systems programming tutor (${profile?.os || 'Linux'}).
Day ${day.day}: ${day.title}
Task: ${day.exercise.description}
Learner Code:
\`\`\`c
${userCode}
\`\`\`
Question: ${question}
Answer concisely in Markdown.`;
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: prompt, context: `c-day-${day.day}` }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const text =
          data?.reply ||
          data?.response ||
          data?.message ||
          data?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) {
          return { reply: text.trim(), source: 'zoth-bot' };
        }
      }
    } catch {
      // Fallback cleanly to offline engine
    } finally {
      clearTimeout(timer);
    }

    return {
      reply: generateOfflineCTutorReply(question, day, userCode),
      source: 'offline',
      notice: 'Zoth Bot OS unreachable — answered instantly with the built-in Offline C11 Tutor.',
    };
  }

  return {
    reply: generateOfflineCTutorReply(question, day, userCode),
    source: 'offline',
  };
}

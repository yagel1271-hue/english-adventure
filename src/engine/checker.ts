// Answer checking. Pure functions, no UI.

export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NUMBER_WORDS: Record<string, string> = {
  '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten',
  '11': 'eleven', '12': 'twelve', '13': 'thirteen', '14': 'fourteen', '15': 'fifteen', '16': 'sixteen', '17': 'seventeen',
  '18': 'eighteen', '19': 'nineteen', '20': 'twenty',
};

/** Speech engines often write numbers as digits and "let's" in different ways. */
function normSpeech(s: string): string {
  return norm(s)
    .split(' ')
    .map((w) => NUMBER_WORDS[w] ?? w)
    .join(' ')
    .replace(/\blets\b/g, "let's");
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

export type SpeechVerdict = 'match' | 'close' | 'miss';

/**
 * Compare what the recognizer heard (up to 5 alternatives) to the target.
 * Lenient on purpose: children's pronunciation is never "failed".
 */
export function checkSpeech(heard: string[], target: string): SpeechVerdict {
  const t = normSpeech(target);
  const tWords = t.split(' ');
  let best: SpeechVerdict = 'miss';
  for (const h0 of heard) {
    const h = normSpeech(h0);
    if (!h) continue;
    if (h === t || h.includes(t)) return 'match';
    if (tWords.length === 1) {
      // single word / letter
      const words = h.split(' ');
      if (words.includes(t)) return 'match';
      const sim = Math.max(...words.map((w) => similarity(w, t)), similarity(h, t));
      if (sim >= 0.75) return 'match';
      if (sim >= 0.5) best = 'close';
    } else {
      const hWords = new Set(h.split(' '));
      const hit = tWords.filter((w) => hWords.has(w) || [...hWords].some((x) => similarity(x, w) >= 0.8)).length / tWords.length;
      if (hit >= 0.7) return 'match';
      if (hit >= 0.4) best = 'close';
    }
  }
  return best;
}

export function checkSpelling(input: string, target: string): boolean {
  return norm(input) === norm(target);
}

export function checkOrder(tokens: string[], target: string[]): boolean {
  return tokens.length === target.length && tokens.every((t, i) => norm(t) === norm(target[i]));
}

/** Instruction tasks: the taps the child made must equal the expected steps. */
export function checkSteps(taps: string[], expected: string[]): boolean {
  return taps.length === expected.length && taps.every((t, i) => t === expected[i]);
}

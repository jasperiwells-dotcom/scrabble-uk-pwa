/**
 * Compact, mobile-friendly UK English (SOWPODS) dictionary.
 * Uses a Set for O(1) validation and a sorted word list with 2-letter bucket
 * bounds for fast O(log k) prefix lookup with minimal RAM overhead on Android.
 */
export class ScrabbleDictionary {
  readonly wordSet: Set<string>;
  readonly sortedWords: string[];
  private readonly twoLetterBounds: Map<string, [number, number]>;
  private readonly lengthByRackCache = new Map<string, string[]>();

  constructor(rawWords: string[]) {
    this.sortedWords = rawWords;
    this.wordSet = new Set(rawWords);
    this.twoLetterBounds = new Map();

    // Build [start, end) bounds for every 2-letter prefix for fast binary search
    let i = 0;
    while (i < rawWords.length) {
      const prefix = rawWords[i].slice(0, 2);
      const start = i;
      while (i < rawWords.length && rawWords[i].slice(0, 2) === prefix) {
        i++;
      }
      this.twoLetterBounds.set(prefix, [start, i]);
    }
  }

  get size(): number {
    return this.sortedWords.length;
  }

  isValidWord(word: string): boolean {
    return this.wordSet.has(word.toUpperCase());
  }

  hasPrefix(prefix: string): boolean {
    const p = prefix.toUpperCase();
    if (p.length === 0) return true;
    if (p.length === 1) {
      // Every A-Z letter starts at least one word in SOWPODS
      const code = p.charCodeAt(0);
      return code >= 65 && code <= 90;
    }
    const bounds = this.twoLetterBounds.get(p.slice(0, 2));
    if (!bounds) return false;
    if (p.length === 2) return true;

    let lo = bounds[0];
    let hi = bounds[1];
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const w = this.sortedWords[mid];
      if (w < p) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo < bounds[1] && this.sortedWords[lo].startsWith(p);
  }

  /**
   * Returns valid next characters that can follow `prefix`.
   * Checks A-Z only against the narrow binary-searched bucket.
   */
  getNextLetters(prefix: string): string[] {
    const p = prefix.toUpperCase();
    const out: string[] = [];
    for (let code = 65; code <= 90; code++) {
      const ch = String.fromCharCode(code);
      if (this.hasPrefix(p + ch)) {
        out.push(ch);
      }
    }
    return out;
  }

  /**
   * Returns words starting with `prefix` bounded in `twoLetterBounds`.
   * Used for fast anchor-based move generation.
   */
  getWordsInRange(prefix: string): [number, number] | null {
    const p = prefix.toUpperCase();
    if (p.length < 2) return null;
    const bounds = this.twoLetterBounds.get(p.slice(0, 2));
    if (!bounds) return null;
    if (p.length === 2) return bounds;

    let lo = bounds[0];
    let hi = bounds[1];
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sortedWords[mid] < p) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const start = lo;
    // Find upper bound using prefix incremented
    let end = bounds[1];
    let hi2 = end;
    while (lo < hi2) {
      const mid = (lo + hi2) >>> 1;
      if (this.sortedWords[mid].startsWith(p)) {
        lo = mid + 1;
      } else {
        hi2 = mid;
      }
    }
    end = lo;
    return start < end ? [start, end] : null;
  }

  /**
   * Checks whether `prefix` is a valid word AND/OR has longer extensions.
   * Returns bitmask: 1 = is word, 2 = has longer extension.
   */
  probePrefix(prefix: string): number {
    const p = prefix.toUpperCase();
    if (p.length === 0) return 2;
    if (p.length === 1) return 2;
    const bounds = this.twoLetterBounds.get(p.slice(0, 2));
    if (!bounds) return 0;

    let lo = bounds[0];
    let hi = bounds[1];
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sortedWords[mid] < p) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    if (lo >= bounds[1]) return 0;

    let mask = 0;
    const w = this.sortedWords[lo];
    if (w === p) {
      mask |= 1;
      if (lo + 1 < bounds[1] && this.sortedWords[lo + 1].startsWith(p)) {
        mask |= 2;
      }
    } else if (w.startsWith(p)) {
      mask |= 2;
    }
    return mask;
  }

  clearCache() {
    this.lengthByRackCache.clear();
  }
}

let cachedDictionaryPromise: Promise<ScrabbleDictionary> | null = null;

export function loadDictionary(): Promise<ScrabbleDictionary> {
  if (!cachedDictionaryPromise) {
    cachedDictionaryPromise = fetch(`${import.meta.env.BASE_URL}sowpods.txt`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to load dictionary (${res.status})`);
        }
        return res.text();
      })
      .then((text) => {
        const words = text
          .split(/\r?\n/)
          .map((w) => w.trim().toUpperCase())
          .filter((w) => w.length >= 2);
        return new ScrabbleDictionary(words);
      });
  }
  return cachedDictionaryPromise;
}

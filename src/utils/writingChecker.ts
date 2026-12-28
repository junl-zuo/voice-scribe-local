export interface WordFreqItem {
  word: string;
  count: number;
  category: 'crutch' | 'repeat' | 'sensitive';
}

export interface WritingCheckReport {
  totalChars: number;
  paragraphCount: number;
  sensitiveHits: WordFreqItem[];
  unclosedQuoteLines: Array<{ paragraphIndex: number; preview: string; snippet: string }>;
  crutchWords: WordFreqItem[];
  repeatedPhrases: WordFreqItem[];
  longSentences: Array<{ preview: string; length: number }>;
}

const COMMON_CRUTCH_WORDS = [
  '然后',
  '突然',
  '只见',
  '不由得',
  '不禁',
  '微微一笑',
  '冷笑一声',
  '缓缓',
  '竟然',
  '居然',
  '其实',
  '就是说',
  '那个',
  '一下子',
  '忍不住',
  '下意识',
  '顿时',
  '瞬间',
  '仿佛',
  '似乎'
];

export function analyzeWritingText(
  text: string,
  customSensitiveWords: string[] = []
): WritingCheckReport {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) {
    return {
      totalChars: 0,
      paragraphCount: 0,
      sensitiveHits: [],
      unclosedQuoteLines: [],
      crutchWords: [],
      repeatedPhrases: [],
      longSentences: []
    };
  }

  const paragraphs = clean
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  // 0. Check custom sensitive / platform banned words
  const sensitiveHits: WordFreqItem[] = [];
  const seenSensitive = new Set<string>();
  for (const rawWord of customSensitiveWords) {
    const w = rawWord.trim();
    if (!w || seenSensitive.has(w)) continue;
    seenSensitive.add(w);
    const count = clean.split(w).length - 1;
    if (count > 0) {
      sensitiveHits.push({ word: w, count, category: 'sensitive' });
    }
  }
  sensitiveHits.sort((a, b) => b.count - a.count);

  // 1. Check common spoken/web-novel crutch words
  const crutchWords: WordFreqItem[] = [];
  for (const word of COMMON_CRUTCH_WORDS) {
    const count = clean.split(word).length - 1;
    if (count >= 2) {
      crutchWords.push({ word, count, category: 'crutch' });
    }
  }
  crutchWords.sort((a, b) => b.count - a.count);

  // 2. Detect unexpected high-frequency 2-3 char Chinese phrases (>= 4 times)
  const crutchSet = new Set(COMMON_CRUTCH_WORDS);
  const stopGrams = new Set([
    '一个',
    '这个',
    '那个',
    '自己',
    '他们',
    '我们',
    '你们',
    '什么',
    '没有',
    '不是',
    '可以',
    '已经',
    '因为',
    '所以',
    '但是',
    '如果',
    '知道',
    '时候',
    '出来',
    '起来',
    '看着',
    '说道',
    '一样',
    '怎么',
    '还是',
    '现在'
  ]);
  const freqMap = new Map<string, number>();
  const chineseRuns = clean.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const run of chineseRuns) {
    for (let i = 0; i <= run.length - 2; i++) {
      const gram = run.slice(i, i + 2);
      if (crutchSet.has(gram) || stopGrams.has(gram)) continue;
      freqMap.set(gram, (freqMap.get(gram) || 0) + 1);
    }
  }

  const repeatedPhrases: WordFreqItem[] = Array.from(freqMap.entries())
    .filter(([, count]) => count >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word, count]) => ({ word, count, category: 'repeat' }));

  // 3. Detect unclosed / mismatched Chinese or straight quotes per paragraph
  const unclosedQuoteLines: Array<{ paragraphIndex: number; preview: string; snippet: string }> = [];
  paragraphs.forEach((p, idx) => {
    const openCurly = (p.match(/“/g) || []).length;
    const closeCurly = (p.match(/”/g) || []).length;
    const straight = (p.match(/"/g) || []).length;
    if (openCurly !== closeCurly || straight % 2 !== 0) {
      unclosedQuoteLines.push({
        paragraphIndex: idx + 1,
        preview: p.length > 46 ? `${p.slice(0, 46)}…` : p,
        snippet: p.slice(0, 12)
      });
    }
  });

  // 4. Detect overly long sentences without major punctuation (> 65 chars)
  const sentences = clean.split(/[。！？!?\n]+/).map((s) => s.trim()).filter(Boolean);
  const longSentences = sentences
    .filter((s) => s.length > 65)
    .slice(0, 6)
    .map((s) => ({
      preview: s.length > 42 ? `${s.slice(0, 42)}…` : s,
      length: s.length
    }));

  return {
    totalChars: clean.replace(/\s+/g, '').length,
    paragraphCount: paragraphs.length,
    sensitiveHits,
    unclosedQuoteLines: unclosedQuoteLines.slice(0, 10),
    crutchWords,
    repeatedPhrases,
    longSentences
  };
}

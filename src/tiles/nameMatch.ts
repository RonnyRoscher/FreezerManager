/**
 * Tolerant matching of typed names against the names of tile photos: word order, compounds
 * („Johannesbeermarmelade“ = „Johannisbeere Marmelade“), singular and plural, and a single
 * typo in longer words do not matter.
 */

const STOPWORDS = new Set(['und', 'mit', 'aus', 'dem', 'der', 'die', 'das', 'von', 'vom', 'in', 'im']);
/** Word ends split off from compound photo names, so their parts match in any order. */
const HEADS = ['marmelade', 'kompott', 'gelee', 'wein'];

/** Lower case, ß and accents folded, common spelling variants unified, words without digits. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, (mark) => (mark === '̈' ? mark : '')) // keep umlauts
    .normalize('NFC')
    .replace(/johannes/g, 'johannis')
    .split(/[^\p{L}\d]+/u)
    .filter((w) => w && !/\d/.test(w) && !STOPWORDS.has(w));
}

/** Word without a plural or inflection ending („pflaumen“, „pflaume“ → „pflaum“). */
function stem(word: string): string {
  const cut = word.replace(/(en|e|s)$/, '');
  return cut.length >= 3 ? cut : word;
}

/** What a photo name requires to be in a typed name. */
export function photoTokens(name: string): string[] {
  return words(name).flatMap((word) => {
    const head = HEADS.find((h) => word.length > h.length + 2 && word.endsWith(h));
    return head ? [stem(word.slice(0, -head.length)), stem(head)] : [stem(word)];
  });
}

export type PreparedText = { joined: string; starts: Set<number> };

/** The typed name as one string without spaces, remembering where its words start. */
export function prepareText(text: string): PreparedText {
  const starts = new Set<number>();
  let joined = '';
  for (const word of words(text)) {
    starts.add(joined.length);
    joined += word;
  }
  return { joined, starts };
}

/** At most one letter added, removed or changed. */
function nearlyEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/**
 * Where the token occurs in the text, as [start, end) ranges. Short tokens (3 letters) only at
 * the start of a word, so „rot“ is not found in „Brot“; from 4 letters also inside compounds;
 * one typo is allowed from 5 letters anywhere and for 4 letters at the start of a word.
 */
function occurrences(text: PreparedText, token: string): [number, number][] {
  const { joined, starts } = text;
  const found: [number, number][] = [];
  for (let i = 0; i < joined.length; i++) {
    const atStart = starts.has(i);
    if (token.length <= 3) {
      if (atStart && joined.startsWith(token, i)) found.push([i, i + token.length]);
      continue;
    }
    if (joined.startsWith(token, i)) {
      found.push([i, i + token.length]);
    } else if (token.length >= 5 || atStart) {
      for (const len of [token.length - 1, token.length, token.length + 1]) {
        if (i + len <= joined.length && nearlyEqual(joined.slice(i, i + len), token)) found.push([i, i + len]);
      }
    }
  }
  return found;
}

/** Whether all tokens occur in the text, each in its own part („Weißkohl“ has no „wein“ besides „weiß“). */
export function containsAll(text: PreparedText, tokens: string[]): boolean {
  const options = [...tokens].sort((a, b) => b.length - a.length).map((t) => occurrences(text, t));
  const place = (index: number, used: [number, number][]): boolean =>
    index === options.length ||
    options[index].some(
      ([from, to]) => used.every(([a, b]) => to <= a || from >= b) && place(index + 1, [...used, [from, to]]),
    );
  return place(0, []);
}

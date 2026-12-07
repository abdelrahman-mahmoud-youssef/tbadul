export interface RouteEntry {
  readonly href: string;
  readonly label: string;
  readonly group: string;
}

const arabicMarks = /[ً-ٰٟـ]/g;

const letterForms: readonly (readonly [RegExp, string])[] = [
  [/[أإآٱ]/g, 'ا'],
  [/ى/g, 'ي'],
  [/ة/g, 'ه'],
  [/ؤ/g, 'و'],
  [/ئ/g, 'ي'],
];

export const normalized = (text: string): string =>
  letterForms
    .reduce((value, [form, base]) => value.replace(form, base), text.replace(arabicMarks, ''))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export const searchRoutes = (
  entries: readonly RouteEntry[],
  query: string,
): readonly RouteEntry[] => {
  const words = normalized(query).split(' ').filter(Boolean);
  if (words.length === 0) return entries;
  const scored = entries.flatMap((entry, index) => {
    const label = normalized(entry.label);
    const haystack = `${label} ${normalized(entry.group)}`;
    if (!words.every((word) => haystack.includes(word))) return [];
    const rank = label.startsWith(words.join(' ')) ? 0 : label.includes(words[0] ?? '') ? 1 : 2;
    return [{ entry, rank, index }];
  });
  return scored.toSorted((a, b) => a.rank - b.rank || a.index - b.index).map(({ entry }) => entry);
};

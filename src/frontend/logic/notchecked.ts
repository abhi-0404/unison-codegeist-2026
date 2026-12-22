const NAMES: Record<string, [string, string]> = {
  extension: ['macro', 'macros'],
  bodiedExtension: ['macro', 'macros'],
  inlineExtension: ['macro', 'macros'],
  media: ['image or file', 'images or files'],
  mediaSingle: ['image or file', 'images or files'],
  mediaGroup: ['image or file', 'images or files'],
  mediaInline: ['image or file', 'images or files'],
  embedCard: ['embedded item', 'embedded items'],
  blockCard: ['page preview', 'page previews'],
  status: ['status label', 'status labels'],
  mention: ['mention', 'mentions'],
  emoji: ['emoji', 'emoji'],
};

/** "2 macros", "1 image or file". Unknown node types are shown as they are, never hidden. */
export function describeNotChecked(types: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const type of types) {
    const label = NAMES[type];
    const key = label ? label[0] : type;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, n]) => {
    const entry = Object.values(NAMES).find((l) => l[0] === key);
    const word = entry ? (n === 1 ? entry[0] : entry[1]) : `${key} ${n === 1 ? 'element' : 'elements'}`;
    return `${n} ${word}`;
  });
}

export function hasNotChecked(notChecked: { source: readonly string[]; target: readonly string[] }): boolean {
  return notChecked.source.length > 0 || notChecked.target.length > 0;
}

/** "2 macros and 1 image or file". */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

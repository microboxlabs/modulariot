/** FNV-1a: a small, stable string hash (the same name gives the same number). */
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * The color of each category of a pie, decided by its name rather than by
 * where its row falls in the results, so a category keeps its color when the
 * rows come back in another order or other categories come and go.
 *
 * A name in `fixed` takes that color. Any other name takes the palette color
 * its name hashes to; when two names land on the same color, the one that
 * sorts later moves to the next free one (while the palette has free colors).
 */
export function categoryColorMap(
  names: readonly string[],
  palette: readonly string[],
  fixed: Readonly<Record<string, string>> = {},
): Map<string, string> {
  const colors = new Map<string, string>();
  const free = [...new Set(names)]
    .filter((name) => {
      const color = Object.hasOwn(fixed, name) ? fixed[name] : undefined;
      if (color) colors.set(name, color);
      return !color;
    })
    .sort((a, b) => a.localeCompare(b));
  if (palette.length === 0) return colors;

  const taken = new Set<number>();
  for (const name of free) {
    const start = hashName(name) % palette.length;
    let index = start;
    for (let step = 0; step < palette.length && taken.has(index); step++) {
      index = (start + step + 1) % palette.length;
    }
    if (taken.has(index)) index = start;
    taken.add(index);
    const color = palette[index];
    if (color) colors.set(name, color);
  }
  return colors;
}

function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (const character of name) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  // Mix the FNV-1a bits before reducing the hash to a small palette index.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Use a fixed color or hash the name independently of the other categories. */
export function categoryColorMap(
  names: readonly string[],
  palette: readonly string[],
  fixed: Readonly<Record<string, string>> = {},
): Map<string, string> {
  const colors = new Map<string, string>();
  for (const name of new Set(names)) {
    const fixedColor = Object.hasOwn(fixed, name) ? fixed[name] : undefined;
    const paletteColor =
      palette.length > 0 ? palette[hashName(name) % palette.length] : undefined;
    const color = fixedColor || paletteColor;
    if (color) colors.set(name, color);
  }
  return colors;
}

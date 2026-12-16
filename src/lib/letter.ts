/** One letter to stand in for a picture: the first real letter, skipping Thai leading vowels (เ แ โ ใ ไ) that can't stand alone. */
export function letterOf(name: string): string {
  const chars = Array.from(name.trim());
  return chars.find((c) => !"เแโใไ".includes(c)) ?? chars[0] ?? "?";
}

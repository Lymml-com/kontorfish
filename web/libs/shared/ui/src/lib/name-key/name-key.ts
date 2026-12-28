/** What two names have in common if they are the same, as the API decides it (ADR 0018). */
export function nameKey(name: string): string {
  // Exactly what .NET's Trim() removes. JavaScript's trim() also removes U+FEFF, but not U+0085.
  return name
    .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
    .toLowerCase();
}

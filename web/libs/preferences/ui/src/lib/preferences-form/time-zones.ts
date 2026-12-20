/** How a time zone is shown: its IANA name with spaces and its current offset, such as `America/New York (UTC-5)`. */
export function showTimeZone(timeZone: string): string {
  const name = timeZone.replace(/_/g, ' ');
  const offset = currentOffset(timeZone);
  return offset ? `${name} (${offset})` : name;
}

/** The IANA name in a text as `showTimeZone` writes it. The API decides whether there is such a time zone. */
export function readTimeZone(text: string): string {
  const name = text
    .replace(/\(UTC[^)]*\)\s*$/, '')
    .trim()
    .replace(/\s+/g, '_');
  const lowerCase = name.toLowerCase();
  return (
    knownTimeZones().find((known) => known.toLowerCase() === lowerCase) ?? name
  );
}

/** Every time zone this browser knows. Some leave out UTC. */
export function knownTimeZones(): string[] {
  return [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'])];
}

/** `undefined` if this browser doesn't know the time zone. */
function currentOffset(timeZone: string): string | undefined {
  try {
    const offset = new Intl.DateTimeFormat('en', {
      timeZone,
      timeZoneName: 'shortOffset',
    })
      .formatToParts()
      .find(({ type }) => type === 'timeZoneName')?.value;
    return offset === 'GMT' ? 'UTC+0' : offset?.replace('GMT', 'UTC');
  } catch {
    return undefined;
  }
}

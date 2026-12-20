import { timeZoneWithSpaces } from '@kontorfish/shared/ui';

/** Current names of time zones that some browsers, such as Chromium, list only by a former one, like Asia/Calcutta. */
const currentNames = [
  'Africa/Asmara',
  'America/Argentina/Buenos_Aires',
  'America/Argentina/Catamarca',
  'America/Argentina/Cordoba',
  'America/Argentina/Jujuy',
  'America/Argentina/Mendoza',
  'America/Atikokan',
  'America/Indiana/Indianapolis',
  'America/Kentucky/Louisville',
  'America/Nuuk',
  'Asia/Ho_Chi_Minh',
  'Asia/Kathmandu',
  'Asia/Kolkata',
  'Asia/Yangon',
  'Atlantic/Faroe',
  'Europe/Kyiv',
  'Pacific/Chuuk',
  'Pacific/Kanton',
  'Pacific/Pohnpei',
];

/** How a time zone is shown: its IANA name with spaces and its current offset, such as `America/New York (UTC-5)`. */
export function showTimeZone(timeZone: string): string {
  const name = timeZoneWithSpaces(timeZone);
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
    [...knownTimeZones(), resolvedName(name)].find(
      (known) => known?.toLowerCase() === lowerCase,
    ) ?? name
  );
}

/** The time zones to suggest: those this browser lists, and others it knows. Some leave out UTC. */
export function knownTimeZones(): string[] {
  const unlisted = [...currentNames, 'UTC'].filter(resolvedName);
  return [
    ...new Set([...Intl.supportedValuesOf('timeZone'), ...unlisted]),
  ].sort();
}

/**
 * The browser's own name for a time zone, which can be a former or another one than the given. `undefined` if it
 * doesn't know the time zone.
 */
function resolvedName(timeZone: string): string | undefined {
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions()
      .timeZone;
  } catch {
    return undefined;
  }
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

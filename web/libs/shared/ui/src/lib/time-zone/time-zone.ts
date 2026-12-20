/** How the IANA name of a time zone is shown, such as `America/New York` for `America/New_York`. */
export function timeZoneWithSpaces(timeZone: string): string {
  return timeZone.replace(/_/g, ' ');
}

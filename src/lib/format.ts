/**
 * A number with English separators ("1,100") whatever the system's language, so
 * an email or chart reads the same on every server and browser.
 */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

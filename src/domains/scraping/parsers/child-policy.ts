/**
 * How a reserve-online.net booking engine counts children: not at all, from a
 * given age (younger guests are infants), or by a band this page does not
 * state (engines shared by several properties set it per property).
 */
export type ChildPolicy =
  | { kind: "adults-only" }
  | { childFrom: number; kind: "band" }
  | { kind: "unknown" };

const CHILDREN_FIELD = /<select[^>]*\sname="children"/u;
const CHILD_BAND = /"children":\{"from":(?<from>\d+)/u;

/** Reads the child policy from a hotel's booking page (`<baseUrl>/`). */
export function parseChildPolicy(html: string): ChildPolicy {
  if (!CHILDREN_FIELD.test(html)) {
    return { kind: "adults-only" };
  }
  const from = html.match(CHILD_BAND)?.groups?.from;
  if (from === undefined) {
    return { kind: "unknown" };
  }
  return { childFrom: Number.parseInt(from, 10), kind: "band" };
}

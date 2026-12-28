import type { HotelConfig } from "@/domains/hotels/types";
import type { ChildPolicy } from "@/domains/scraping/parsers/child-policy";

/** How one hotel counts the party's children. */
export interface Occupancy {
  childAges: number[];
  children: number;
  /** Why the hotel cannot take this party; null when it can. */
  excluded: string | null;
  infants: number;
  /** How the children were counted, for the report; null when it needs no note. */
  note: string | null;
}

function count(amount: number, one: string, many: string): string {
  return `${amount} ${amount === 1 ? one : many}`;
}

function asChildren(childAges: number[], note: string | null): Occupancy {
  return {
    childAges,
    children: childAges.length,
    excluded: null,
    infants: 0,
    note,
  };
}

/**
 * Splits the children into the hotel's own "children" and "infants". Each
 * hotel sets the age its child rate starts at, so a 2-year-old is a child in
 * one hotel and an infant in the next. `policy` is null when the hotel's
 * booking page could not be read.
 */
export function occupancyFor(
  hotel: HotelConfig,
  policy: ChildPolicy | null,
  childAges: number[]
): Occupancy {
  if (childAges.length === 0 || hotel.strategyType === "hvd") {
    // HVD prices each child by age, so it needs no split.
    return asChildren(childAges, null);
  }
  if (policy === null || policy.kind === "unknown") {
    return asChildren(
      childAges,
      `Age band not found: counted as ${count(childAges.length, "child", "children")}`
    );
  }
  if (policy.kind === "adults-only") {
    return {
      childAges,
      children: 0,
      excluded: "Does not take children",
      infants: 0,
      note: null,
    };
  }
  const children = childAges.filter((age) => age >= policy.childFrom).length;
  const infants = childAges.length - children;
  const counted = [
    children > 0 ? count(children, "child", "children") : "",
    infants > 0 ? count(infants, "infant", "infants") : "",
  ].filter(Boolean);
  return {
    childAges,
    children,
    excluded: null,
    infants,
    note: `Child rate from age ${policy.childFrom}: ${counted.join(", ")}`,
  };
}

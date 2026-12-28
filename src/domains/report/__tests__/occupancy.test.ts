import { describe, expect, it } from "vitest";
import { occupancyFor } from "../occupancy";
import { ekies, reinaDelMar } from "./fixtures";

describe("occupancyFor", () => {
  it("has nothing to split without children", () => {
    expect(occupancyFor(ekies, { kind: "adults-only" }, [])).toEqual({
      childAges: [],
      children: 0,
      excluded: null,
      infants: 0,
      note: null,
    });
  });

  it("counts a child below the hotel's child rate as an infant", () => {
    expect(occupancyFor(ekies, { childFrom: 3, kind: "band" }, [2])).toEqual({
      childAges: [2],
      children: 0,
      excluded: null,
      infants: 1,
      note: "Child rate from age 3: 1 infant",
    });
  });

  it("counts a child at the hotel's child rate as a child", () => {
    const occupancy = occupancyFor(ekies, { childFrom: 2, kind: "band" }, [2]);
    expect(occupancy).toMatchObject({ children: 1, infants: 0 });
    expect(occupancy.note).toBe("Child rate from age 2: 1 child");
  });

  it("splits several children and uses plurals", () => {
    const occupancy = occupancyFor(
      ekies,
      { childFrom: 4, kind: "band" },
      [1, 2, 5, 9]
    );
    expect(occupancy).toMatchObject({ children: 2, infants: 2 });
    expect(occupancy.note).toBe("Child rate from age 4: 2 children, 2 infants");
  });

  it("excludes a hotel that takes no children", () => {
    expect(occupancyFor(ekies, { kind: "adults-only" }, [2])).toMatchObject({
      children: 0,
      excluded: "Does not take children",
      infants: 0,
      note: null,
    });
  });

  it("counts everyone as a child when the band is unknown or unread", () => {
    expect(occupancyFor(ekies, { kind: "unknown" }, [2])).toMatchObject({
      children: 1,
      excluded: null,
      infants: 0,
      note: "Age band not found: counted as 1 child",
    });
    expect(occupancyFor(ekies, null, [2, 5]).note).toBe(
      "Age band not found: counted as 2 children"
    );
  });

  it("leaves HVD hotels to price each child by age", () => {
    expect(occupancyFor(reinaDelMar, null, [2])).toEqual({
      childAges: [2],
      children: 1,
      excluded: null,
      infants: 0,
      note: null,
    });
  });
});

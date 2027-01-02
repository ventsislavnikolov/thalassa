import { afterEach, describe, expect, it, vi } from "vitest";
import { formatNumber } from "../format";

describe("formatNumber", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("separates thousands with a comma", () => {
    expect(formatNumber(1100)).toBe("1,100");
    expect(formatNumber(950)).toBe("950");
  });

  it("asks for English, not the system's language", () => {
    const format = vi.spyOn(Number.prototype, "toLocaleString");

    formatNumber(1100);

    expect(format).toHaveBeenCalledWith("en-US");
  });
});

import { describe, expect, it } from "vitest";
import { resolveToday, todayIso } from "../src/dates";

describe("dates: current-date defaults", () => {
  it("todayIso formats the given instant in the given timezone", () => {
    const instant = new Date("2026-12-02T03:30:00Z");
    expect(todayIso("America/Denver", instant)).toBe("2026-12-01");
    expect(todayIso("UTC", instant)).toBe("2026-12-02");
  });

  it("resolveToday keeps a valid explicit override", () => {
    expect(resolveToday("2026-11-16")).toBe("2026-11-16");
  });

  it("resolveToday falls back to the current date when no override is given", () => {
    expect(resolveToday()).toBe(todayIso());
    expect(resolveToday("")).toBe(todayIso());
    expect(resolveToday(undefined, "UTC")).toBe(todayIso("UTC"));
  });

  it("resolveToday rejects a malformed override instead of guessing", () => {
    expect(() => resolveToday("11/16/2026")).toThrow(/expected YYYY-MM-DD/);
  });
});

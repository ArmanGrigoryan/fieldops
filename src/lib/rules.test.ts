import { describe, expect, it } from "vitest";
import {
  brusselsInput, brusselsToUtc, canCancel, canNote, canPhoto, canSchedule, canTick, checkMove, completionRate, isOverdue, overlaps,
  parseChecklist, sniffImage, tasksComplete, validDescription, validDuration, validEmail, validStart, validSummary, windowEnd, type Status,
} from "./rules";

const ALL: Status[] = ["REQUESTED", "SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED", "CANCELLED"];

describe("workflow", () => {
  it("allows only the forward steps and cancelling before arrival", () => {
    const allowed: [Status, Status][] = [
      ["REQUESTED", "SCHEDULED"], ["REQUESTED", "CANCELLED"], ["SCHEDULED", "EN_ROUTE"], ["SCHEDULED", "CANCELLED"],
      ["EN_ROUTE", "ON_SITE"], ["EN_ROUTE", "CANCELLED"], ["ON_SITE", "COMPLETED"],
    ];
    for (const a of ALL) for (const b of ALL) expect(checkMove(a, b)).toBe(allowed.some(([x, y]) => x === a && y === b));
  });
  it("gates actions by status", () => {
    expect(ALL.filter(canSchedule)).toEqual(["REQUESTED", "SCHEDULED"]);
    expect(ALL.filter(canCancel)).toEqual(["REQUESTED", "SCHEDULED", "EN_ROUTE"]);
    expect(ALL.filter(canTick)).toEqual(["ON_SITE"]);
    expect(ALL.filter(canPhoto)).toEqual(["ON_SITE"]);
    expect(ALL.filter(canNote)).toEqual(["SCHEDULED", "EN_ROUTE", "ON_SITE"]);
  });
});

describe("validation", () => {
  it("checks emails, text lengths and duration", () => {
    expect(validEmail("a@b.co")).toBe(true);
    expect(validEmail("a@b")).toBe(false);
    expect(validDescription("short")).toBe(false);
    expect(validDescription("The boiler keeps switching off")).toBe(true);
    expect(validSummary("ok")).toBe(false);
    expect(validDuration(14)).toBe(false);
    expect(validDuration(15)).toBe(true);
    expect(validDuration(480)).toBe(true);
    expect(validDuration(481)).toBe(false);
    expect(validDuration(30.5)).toBe(false);
  });
  it("parses a checklist: trims, dedupes, limits", () => {
    expect(parseChecklist("  Check pressure \n\ncheck pressure\nClean filter")).toEqual(["Check pressure", "Clean filter"]);
    expect(parseChecklist("")).toBeNull();
    expect(parseChecklist("ab")).toBeNull();
    expect(parseChecklist(Array.from({ length: 13 }, (_, i) => `Task number ${i}`).join("\n"))).toBeNull();
    expect(parseChecklist("x".repeat(81))).toBeNull();
  });
  it("needs every task done", () => {
    expect(tasksComplete([])).toBe(false);
    expect(tasksComplete([{ done: true }, { done: false }])).toBe(false);
    expect(tasksComplete([{ done: true }, { done: true }])).toBe(true);
  });
});

describe("scheduling", () => {
  it("converts Brussels wall time to UTC across winter and summer time", () => {
    expect(brusselsToUtc("2040-01-10T09:00")?.toISOString()).toBe("2040-01-10T08:00:00.000Z");
    expect(brusselsToUtc("2040-07-10T09:00")?.toISOString()).toBe("2040-07-10T07:00:00.000Z");
  });
  it("rejects garbage and times that do not exist (spring-forward gap)", () => {
    expect(brusselsToUtc("tomorrow")).toBeNull();
    expect(brusselsToUtc("2040-03-25T02:30")).toBeNull();
    expect(brusselsToUtc("2040-02-30T09:00")).toBeNull();
  });
  it("round-trips through the input format", () => {
    expect(brusselsInput(brusselsToUtc("2040-10-28T10:15")!)).toBe("2040-10-28T10:15");
  });
  it("computes the window end and overlap with half-open intervals", () => {
    const a = new Date("2040-01-01T09:00:00Z");
    const e = windowEnd(a, 60);
    expect(e.toISOString()).toBe("2040-01-01T10:00:00.000Z");
    expect(overlaps(a, e, e, new Date("2040-01-01T11:00:00Z"))).toBe(false); // back to back is fine
    expect(overlaps(a, e, new Date("2040-01-01T09:59:00Z"), new Date("2040-01-01T11:00:00Z"))).toBe(true);
    expect(overlaps(a, e, new Date("2039-12-31T08:00:00Z"), new Date("2040-01-01T09:00:00Z"))).toBe(false);
  });
  it("accepts only near-future starts", () => {
    const now = new Date("2040-01-01T12:00:00Z");
    expect(validStart(new Date("2040-01-01T12:30:00Z"), now)).toBe(true);
    expect(validStart(new Date("2040-01-01T11:00:00Z"), now)).toBe(false);
    expect(validStart(new Date("2042-01-01T12:00:00Z"), now)).toBe(false);
  });
  it("flags overdue appointments only before the technician is on site", () => {
    const end = new Date("2040-01-01T10:00:00Z");
    const later = new Date("2040-01-01T10:01:00Z");
    expect(isOverdue(end, "SCHEDULED", later)).toBe(true);
    expect(isOverdue(end, "EN_ROUTE", later)).toBe(true);
    expect(isOverdue(end, "ON_SITE", later)).toBe(false);
    expect(isOverdue(end, "SCHEDULED", end)).toBe(false);
    expect(isOverdue(null, "REQUESTED", later)).toBe(false);
  });
});

describe("photos and statistics", () => {
  it("recognises images by content, not by name", () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it("computes the completion rate", () => {
    expect(completionRate(0, 0)).toBe(0);
    expect(completionRate(3, 1)).toBe(75);
    expect(completionRate(1, 2)).toBe(33);
  });
});

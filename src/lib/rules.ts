// Pure business rules for FieldOps (no database): the job workflow, scheduling windows, checklists,
// photo validation and statistics. Covered by rules.test.ts.

export type Status = "REQUESTED" | "SCHEDULED" | "EN_ROUTE" | "ON_SITE" | "COMPLETED" | "CANCELLED";

/** Statuses in which a technician holds the time slot. */
export const HOLDING: Status[] = ["SCHEDULED", "EN_ROUTE", "ON_SITE"];
export const OPEN: Status[] = ["REQUESTED", "SCHEDULED", "EN_ROUTE", "ON_SITE"];
export const FINAL: Status[] = ["COMPLETED", "CANCELLED"];

const NEXT: Record<Status, Status[]> = {
  REQUESTED: ["SCHEDULED", "CANCELLED"],
  SCHEDULED: ["EN_ROUTE", "CANCELLED"],
  EN_ROUTE: ["ON_SITE", "CANCELLED"],
  ON_SITE: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function checkMove(from: Status, to: Status): boolean {
  return NEXT[from].includes(to);
}

/** The appointment can be set or changed until the technician is on the way. */
export const canSchedule = (s: Status) => s === "REQUESTED" || s === "SCHEDULED";
export const canCancel = (s: Status) => s === "REQUESTED" || s === "SCHEDULED" || s === "EN_ROUTE";
/** Checklist, notes and photos belong to the visit: only while the technician is on site (notes also on the way). */
export const canTick = (s: Status) => s === "ON_SITE";
export const canNote = (s: Status) => s === "SCHEDULED" || s === "EN_ROUTE" || s === "ON_SITE";
export const canPhoto = (s: Status) => s === "ON_SITE";

// ---- Validation ----

export const validName = (s: string) => s.trim().length >= 2 && s.trim().length <= 60;
export const validAddress = (s: string) => s.trim().length >= 5 && s.trim().length <= 140;
export const validDescription = (s: string) => s.trim().length >= 10 && s.trim().length <= 600;
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.trim().length <= 120;
export const validSummary = (s: string) => s.trim().length >= 10 && s.trim().length <= 600;
export const validNote = (s: string) => s.trim().length >= 2 && s.trim().length <= 500;
export const validReason = (s: string) => s.trim().length >= 3 && s.trim().length <= 160;
export const validDuration = (n: number) => Number.isInteger(n) && n >= 15 && n <= 480;

/** Cleans a checklist typed one task per line: trims, drops empties and duplicates, 1-12 tasks of 3-80 characters. */
export function parseChecklist(raw: string): string[] | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim().replace(/\s+/g, " ");
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  if (out.length < 1 || out.length > 12 || out.some((t) => t.length < 3 || t.length > 80)) return null;
  return out;
}

export const tasksComplete = (tasks: { done: boolean }[]) => tasks.length > 0 && tasks.every((t) => t.done);
export const tasksDone = (tasks: { done: boolean }[]) => tasks.filter((t) => t.done).length;

// ---- Scheduling ----

export const TZ = "Europe/Brussels";

function offsetMs(utcMs: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(utcMs))
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Turns a `datetime-local` value ("2040-03-05T09:30", Brussels wall time) into a UTC Date; null when invalid or nonexistent (DST gap). */
export function brusselsToUtc(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - offsetMs(guess);
  utc = guess - offsetMs(utc);
  const back = brusselsInput(new Date(utc));
  return back === value.trim() ? new Date(utc) : null;
}

/** The inverse: a UTC Date as a `datetime-local` value in Brussels time. */
export function brusselsInput(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export const windowEnd = (start: Date, durationMin: number) => new Date(start.getTime() + durationMin * 60_000);

/** Half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap. */
export const overlaps = (aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) => aStart < bEnd && bStart < aEnd;

/** Appointments must be in the future (a small grace for clock differences) and within a year. */
export function validStart(start: Date, now: Date): boolean {
  return start.getTime() > now.getTime() - 60_000 && start.getTime() < now.getTime() + 366 * 86_400_000;
}

/** An appointment is overdue when its window has ended but the job is not finished (and the technician is not on site). */
export function isOverdue(endsAt: Date | null, status: Status, now: Date): boolean {
  return !!endsAt && (status === "SCHEDULED" || status === "EN_ROUTE") && now.getTime() > endsAt.getTime();
}

// ---- Photos ----

export const MAX_PHOTO_BYTES = 600 * 1024;
export const MAX_PHOTOS = 3;

/** Detects JPEG, PNG or WebP from the first bytes (never trusts the browser's content type). */
export function sniffImage(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

// ---- Statistics ----

/** Share of finished jobs that were completed (not cancelled), in whole percent; 0 when nothing finished. */
export function completionRate(completed: number, cancelled: number): number {
  const total = completed + cancelled;
  return total === 0 ? 0 : Math.round((completed / total) * 100);
}

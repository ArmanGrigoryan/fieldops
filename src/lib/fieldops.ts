import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import {
  FINAL, HOLDING, MAX_PHOTOS, MAX_PHOTO_BYTES, OPEN, brusselsInput, brusselsToUtc, canCancel, canNote, canPhoto, canSchedule, canTick, checkMove, completionRate,
  isOverdue, parseChecklist, sniffImage, tasksComplete, validAddress, validDescription, validDuration, validName, validNote, validReason, validStart, validSummary,
  windowEnd, type Status,
} from "@/lib/rules";

export class FieldError extends Error {
  constructor(
    public code: "INVALID" | "NOT_FOUND" | "INACTIVE" | "BAD_STATE" | "WRONG_TECH" | "TECH_BUSY" | "TASKS_OPEN" | "TOO_MANY_PHOTOS" | "BAD_PHOTO" | "DUPLICATE" | "PAST",
    public detail?: string,
  ) {
    super(code);
  }
}

type Tx = Prisma.TransactionClient;
const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { maxWait: 15_000, timeout: 30_000 });
const log = (tx: Tx, actor: string, action: string, entity: string, entityId?: string, detail?: string) => tx.activityLog.create({ data: { actor, action, entity, entityId, detail } });
const ev = (tx: Tx, jobId: string, from: Status | null, to: Status, actor: string, note?: string, at?: Date) =>
  tx.jobEvent.create({ data: { jobId, fromStatus: from, toStatus: to, actor, note: note ?? null, ...(at ? { createdAt: at } : {}) } });

const isOverlapViolation = (e: unknown) => String((e as { message?: string })?.message ?? e).includes("job_no_overlap");

// ---- Customer request ----

export const createInput = z.object({
  customerName: z.string().trim(),
  customerEmail: z.string().trim().email().max(120),
  siteAddress: z.string().trim(),
  description: z.string().trim(),
  serviceTypeId: z.string().min(1),
  locale: z.enum(["en", "nl", "fr"]).default("en"),
});

/** Creates a service request. Only the data needed to do the job is stored: contact name and email, the site address and a description. */
export async function createJob(raw: unknown, actor = "customer", now = new Date()) {
  const p = createInput.safeParse(raw);
  if (!p.success) throw new FieldError("INVALID");
  const i = p.data;
  if (!validName(i.customerName) || !validAddress(i.siteAddress) || !validDescription(i.description)) throw new FieldError("INVALID");
  const st = await db.serviceType.findUnique({ where: { id: i.serviceTypeId } });
  if (!st) throw new FieldError("NOT_FOUND");
  if (!st.active) throw new FieldError("INACTIVE", st.name);
  const token = randomBytes(18).toString("base64url");
  return inTx(async (tx) => {
    const j = await tx.job.create({
      data: {
        token, customerName: i.customerName, customerEmail: i.customerEmail.toLowerCase(), siteAddress: i.siteAddress, description: i.description, serviceTypeId: st.id, locale: i.locale, createdAt: now,
        tasks: { create: st.checklist.map((label, position) => ({ label, position })) },
      },
    });
    await ev(tx, j.id, null, "REQUESTED", actor, undefined, now);
    await log(tx, actor, "job.created", "Job", j.id, `#${j.jobNo} ${st.name}`);
    return j;
  });
}

// ---- Scheduling ----

/**
 * Sets (or moves, until the technician is on the way) the appointment and the technician. The appointment window is start + the service's
 * duration. A per-technician lock plus an overlap check (and a database exclusion constraint as a backstop) keep one technician from holding
 * two overlapping appointments, even when two dispatchers book at the same moment.
 */
export async function schedule(jobId: string, technicianId: string, startsAt: Date, actor: string, now = new Date()) {
  try {
    return await inTx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"tech:" + technicianId}))`;
      const [job, tech] = await Promise.all([tx.job.findUnique({ where: { id: jobId }, include: { serviceType: true } }), tx.technician.findUnique({ where: { id: technicianId } })]);
      if (!job || !tech) throw new FieldError("NOT_FOUND");
      if (!tech.active) throw new FieldError("INACTIVE", tech.name);
      if (!canSchedule(job.status as Status)) throw new FieldError("BAD_STATE");
      if (!validStart(startsAt, now)) throw new FieldError("PAST");
      const endsAt = windowEnd(startsAt, job.serviceType.durationMin);
      const clash = await tx.job.count({ where: { technicianId, id: { not: jobId }, status: { in: HOLDING }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
      if (clash > 0) throw new FieldError("TECH_BUSY", tech.name);
      const res = await tx.job.updateMany({ where: { id: jobId, status: { in: ["REQUESTED", "SCHEDULED"] } }, data: { status: "SCHEDULED", technicianId, startsAt, endsAt } });
      if (res.count === 0) throw new FieldError("BAD_STATE");
      const when = brusselsInput(startsAt).replace("T", " ");
      await ev(tx, jobId, job.status as Status, "SCHEDULED", actor, `${job.status === "SCHEDULED" ? "Rescheduled" : "Scheduled"}: ${tech.name}, ${when}`, now);
      await log(tx, actor, "job.scheduled", "Job", jobId, `#${job.jobNo} -> ${tech.name} ${when}`);
    });
  } catch (e) {
    if (isOverlapViolation(e)) throw new FieldError("TECH_BUSY");
    throw e;
  }
}

/** Parses the dispatcher's `datetime-local` value (Brussels wall time) and schedules. */
export async function scheduleFromInput(jobId: string, technicianId: string, local: string, actor: string, now = new Date()) {
  const d = brusselsToUtc(local);
  if (!d) throw new FieldError("INVALID");
  return schedule(jobId, technicianId, d, actor, now);
}

// ---- Status changes ----

type StepOpts = { actingTechId?: string; summary?: string; reason?: string; now?: Date };

/**
 * One status change: start travel, arrive, complete or cancel. A technician can only act on their own jobs. Arrival and travel are manual
 * buttons; nothing is tracked. Completing needs every checklist task done and a written summary.
 */
export async function step(jobId: string, to: Status, actor: string, o: StepOpts = {}) {
  const now = o.now ?? new Date();
  return inTx(async (tx) => {
    const j = await tx.job.findUnique({ where: { id: jobId }, include: { tasks: true } });
    if (!j) throw new FieldError("NOT_FOUND");
    if (o.actingTechId && j.technicianId !== o.actingTechId) throw new FieldError("WRONG_TECH");
    const from = j.status as Status;
    if (!checkMove(from, to)) throw new FieldError("BAD_STATE");
    const data: Prisma.JobUpdateManyMutationInput = { status: to };
    let note: string | undefined;
    if (to === "COMPLETED") {
      const sum = (o.summary ?? "").trim();
      if (!validSummary(sum)) throw new FieldError("INVALID");
      if (!tasksComplete(j.tasks)) throw new FieldError("TASKS_OPEN");
      data.completionSummary = sum;
      data.completedAt = now;
      note = sum;
    }
    if (to === "CANCELLED") {
      if (!canCancel(from)) throw new FieldError("BAD_STATE");
      const why = (o.reason ?? "").trim();
      if (!validReason(why)) throw new FieldError("INVALID");
      data.cancelReason = why;
      note = why;
    }
    const res = await tx.job.updateMany({ where: { id: jobId, status: from }, data });
    if (res.count === 0) throw new FieldError("BAD_STATE");
    await ev(tx, jobId, from, to, actor, note, now);
    await log(tx, actor, `job.${to.toLowerCase()}`, "Job", jobId, `#${j.jobNo}`);
  });
}

// ---- The visit: checklist, notes, photos ----

async function visitJob(tx: Tx, jobId: string, techId?: string) {
  const j = await tx.job.findUnique({ where: { id: jobId } });
  if (!j) throw new FieldError("NOT_FOUND");
  if (techId && j.technicianId !== techId) throw new FieldError("WRONG_TECH");
  return j;
}

export async function setTask(taskId: string, done: boolean, actor: string, techId?: string) {
  return inTx(async (tx) => {
    const t = await tx.jobTask.findUnique({ where: { id: taskId } });
    if (!t) throw new FieldError("NOT_FOUND");
    const j = await visitJob(tx, t.jobId, techId);
    if (!canTick(j.status as Status)) throw new FieldError("BAD_STATE");
    await tx.jobTask.update({ where: { id: taskId }, data: { done } });
    await log(tx, actor, done ? "task.done" : "task.undone", "Job", j.id, `#${j.jobNo} ${t.label}`);
  });
}

export async function addNote(jobId: string, text: string, author: string, techId?: string) {
  const t = text.trim();
  if (!validNote(t)) throw new FieldError("INVALID");
  return inTx(async (tx) => {
    const j = await visitJob(tx, jobId, techId);
    if (!canNote(j.status as Status)) throw new FieldError("BAD_STATE");
    await tx.jobNote.create({ data: { jobId, author, text: t } });
  });
}

/** Stores an optional photo (JPEG, PNG or WebP up to 600 KB, at most 3 per job). The type comes from the bytes, not from the browser. */
export async function addPhoto(jobId: string, bytes: Uint8Array, author: string, techId?: string) {
  if (bytes.length < 1 || bytes.length > MAX_PHOTO_BYTES) throw new FieldError("BAD_PHOTO");
  const mime = sniffImage(bytes);
  if (!mime) throw new FieldError("BAD_PHOTO");
  return inTx(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"photos:" + jobId}))`;
    const j = await visitJob(tx, jobId, techId);
    if (!canPhoto(j.status as Status)) throw new FieldError("BAD_STATE");
    if ((await tx.jobPhoto.count({ where: { jobId } })) >= MAX_PHOTOS) throw new FieldError("TOO_MANY_PHOTOS");
    const p = await tx.jobPhoto.create({ data: { jobId, mime, bytes: Buffer.from(bytes), sizeBytes: bytes.length, author } });
    await log(tx, author, "photo.added", "Job", jobId, `#${j.jobNo} ${bytes.length} bytes`);
    return p.id;
  });
}

export const getPhoto = (id: string) => db.jobPhoto.findUnique({ where: { id } });

// ---- Views ----

/** What the customer sees on the private progress page. Internal notes and photos are never included. */
export async function trackView(token: string) {
  const j = await db.job.findUnique({
    where: { token },
    include: { serviceType: true, technician: { select: { name: true } }, tasks: { orderBy: { position: "asc" } }, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!j) return null;
  return {
    jobNo: j.jobNo, status: j.status as Status, serviceName: j.serviceType.name, siteAddress: j.siteAddress, description: j.description,
    technicianFirstName: j.technician?.name.split(" ")[0] ?? null, startsAt: j.startsAt, endsAt: j.endsAt, summary: j.completionSummary, cancelReason: j.cancelReason,
    tasksTotal: j.tasks.length, tasksDone: j.tasks.filter((t) => t.done).length,
    events: j.events.map((e) => ({ id: e.id, toStatus: e.toStatus as Status, at: e.createdAt })),
  };
}

export const techJobs = (technicianId: string) =>
  db.job.findMany({
    where: { technicianId, status: { in: HOLDING } },
    include: { serviceType: true, tasks: { orderBy: { position: "asc" } }, notes: { orderBy: { createdAt: "desc" } }, photos: { select: { id: true, sizeBytes: true } } },
    orderBy: { startsAt: "asc" },
  });

export const schedulerRows = () =>
  db.job.findMany({ where: { status: { in: HOLDING } }, include: { serviceType: true, technician: { select: { name: true } } }, orderBy: { startsAt: "asc" } });

/** Start of today and tomorrow in Brussels, as UTC dates. */
export function brusselsDay(now: Date): { from: Date; to: Date } {
  const day = brusselsInput(now).slice(0, 10);
  const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { from: brusselsToUtc(`${day}T00:00`)!, to: brusselsToUtc(`${next}T00:00`)! };
}

export async function stats(now = new Date()) {
  const { from, to } = brusselsDay(now);
  const [jobs, techs] = await Promise.all([
    db.job.findMany({ select: { status: true, technicianId: true, startsAt: true, endsAt: true } }),
    db.technician.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const open = jobs.filter((j) => OPEN.includes(j.status as Status));
  const completed = jobs.filter((j) => j.status === "COMPLETED").length;
  const cancelled = jobs.filter((j) => j.status === "CANCELLED").length;
  const today = (j: { startsAt: Date | null }) => !!j.startsAt && j.startsAt >= from && j.startsAt < to;
  return {
    open: open.length,
    unscheduled: jobs.filter((j) => j.status === "REQUESTED").length,
    today: jobs.filter((j) => HOLDING.includes(j.status as Status) && today(j)).length,
    overdue: jobs.filter((j) => isOverdue(j.endsAt, j.status as Status, now)).length,
    completed,
    cancelled,
    rate: completionRate(completed, cancelled),
    workload: techs.map((t) => ({
      tech: t,
      holding: jobs.filter((j) => j.technicianId === t.id && HOLDING.includes(j.status as Status)).length,
      today: jobs.filter((j) => j.technicianId === t.id && HOLDING.includes(j.status as Status) && today(j)).length,
    })),
    finalCount: jobs.filter((j) => FINAL.includes(j.status as Status)).length,
  };
}

// ---- Setup (owner) ----

export async function createServiceType(i: { name: string; durationMin: number; checklist: string }, actor: string) {
  const n = i.name.trim();
  const list = parseChecklist(i.checklist);
  if (n.length < 2 || n.length > 40 || !validDuration(i.durationMin) || !list) throw new FieldError("INVALID");
  if (await db.serviceType.findUnique({ where: { name: n } })) throw new FieldError("DUPLICATE", n);
  return inTx(async (tx) => {
    const s = await tx.serviceType.create({ data: { name: n, durationMin: i.durationMin, checklist: list } });
    await log(tx, actor, "service.created", "ServiceType", s.id, n);
    return s;
  });
}

/** New checklists apply to new jobs only; jobs already created keep their own tasks. */
export async function updateServiceType(id: string, i: { durationMin: number; checklist: string; active: boolean }, actor: string) {
  const list = parseChecklist(i.checklist);
  if (!validDuration(i.durationMin) || !list) throw new FieldError("INVALID");
  if (!(await db.serviceType.findUnique({ where: { id } }))) throw new FieldError("NOT_FOUND");
  await db.$transaction([
    db.serviceType.update({ where: { id }, data: { durationMin: i.durationMin, checklist: list, active: i.active } }),
    db.activityLog.create({ data: { actor, action: "service.updated", entity: "ServiceType", entityId: id, detail: `${i.durationMin} min, ${list.length} tasks, active ${i.active}` } }),
  ]);
}

export async function createTechnician(i: { name: string; skills: string }, actor: string) {
  const n = i.name.trim();
  const s = i.skills.trim();
  if (n.length < 2 || n.length > 40 || s.length > 80) throw new FieldError("INVALID");
  return inTx(async (tx) => {
    const t = await tx.technician.create({ data: { name: n, skills: s } });
    await log(tx, actor, "technician.created", "Technician", t.id, n);
    return t;
  });
}

export async function updateTechnician(id: string, i: { skills: string; active: boolean }, actor: string) {
  const s = i.skills.trim();
  if (s.length > 80) throw new FieldError("INVALID");
  if (!(await db.technician.findUnique({ where: { id } }))) throw new FieldError("NOT_FOUND");
  if (!i.active && (await db.job.count({ where: { technicianId: id, status: { in: HOLDING } } })) > 0) throw new FieldError("BAD_STATE");
  await db.$transaction([
    db.technician.update({ where: { id }, data: { skills: s, active: i.active } }),
    db.activityLog.create({ data: { actor, action: "technician.updated", entity: "Technician", entityId: id, detail: `active ${i.active}` } }),
  ]);
}

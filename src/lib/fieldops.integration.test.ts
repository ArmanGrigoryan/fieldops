import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  FieldError, addNote, addPhoto, createJob, createServiceType, createTechnician, schedule, scheduleFromInput, setTask, stats, step, techJobs, trackView, updateServiceType, updateTechnician,
} from "@/lib/fieldops";

// All times are in 2040 ("now" is passed in), so these tests never touch the demo jobs (which are for the real current time).
const NOW = new Date("2040-02-01T08:00:00Z");
const at = (h: number, m = 0) => new Date(Date.UTC(2040, 1, 1, 9 + h, m)); // 09:00Z + h (Feb = winter time, Brussels = UTC+1)
const tag = `T${Date.now() % 100000}`;
const emailDomain = "@field-test.example";
const techIds: string[] = [];
const serviceIds: string[] = [];
let service = "";
let n = 0;

const tech = async () => {
  const t = await createTechnician({ name: `Test tech ${tag}-${++n}`, skills: "all" }, "test");
  techIds.push(t.id);
  return t.id;
};
const job = (over: Record<string, unknown> = {}) =>
  createJob({ customerName: "Test Customer", customerEmail: `cust${emailDomain}`, siteAddress: `${++n} Test Street, Brussels`, description: "The heating makes a loud noise", serviceTypeId: service, ...over }, "test", NOW);
const row = (id: string) => db.job.findUniqueOrThrow({ where: { id }, include: { tasks: true, events: true } });
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
/** Schedules a job and walks it to "on site". */
async function toSite(techId: string, start = at(0)) {
  const j = await job();
  await schedule(j.id, techId, start, "test", NOW);
  await step(j.id, "EN_ROUTE", "test", { actingTechId: techId, now: NOW });
  await step(j.id, "ON_SITE", "test", { actingTechId: techId, now: NOW });
  return j.id;
}
const code = async (p: Promise<unknown>) => p.then(() => "OK", (e: unknown) => (e instanceof FieldError ? e.code : String(e)));

beforeAll(async () => {
  const s = await createServiceType({ name: `Test service ${tag}`, durationMin: 60, checklist: "Inspect the unit\nReplace the part\nTest and clean up" }, "test");
  service = s.id;
  serviceIds.push(s.id);
});
afterAll(async () => {
  await db.job.deleteMany({ where: { customerEmail: { endsWith: emailDomain } } });
  await db.technician.deleteMany({ where: { id: { in: techIds } } });
  await db.serviceType.deleteMany({ where: { id: { in: serviceIds } } });
  await db.activityLog.deleteMany({ where: { actor: "test" } });
  await db.$disconnect();
});

describe("requests", () => {
  it("creates a REQUESTED job with the checklist copied from the service and a token", async () => {
    const j = await job();
    const r = await row(j.id);
    expect(r.status).toBe("REQUESTED");
    expect(r.token.length).toBeGreaterThan(20);
    expect(r.tasks.map((t) => t.label)).toEqual(["Inspect the unit", "Replace the part", "Test and clean up"]);
    expect(r.events).toHaveLength(1);
  });
  it("rejects bad input, unknown and inactive services", async () => {
    expect(await code(job({ customerName: "A" }))).toBe("INVALID");
    expect(await code(job({ customerEmail: "nope" }))).toBe("INVALID");
    expect(await code(job({ siteAddress: "x" }))).toBe("INVALID");
    expect(await code(job({ description: "too short" }))).toBe("INVALID");
    expect(await code(job({ serviceTypeId: "does-not-exist" }))).toBe("NOT_FOUND");
    const s = await createServiceType({ name: `Off ${tag}`, durationMin: 30, checklist: "Do the thing" }, "test");
    serviceIds.push(s.id);
    await updateServiceType(s.id, { durationMin: 30, checklist: "Do the thing", active: false }, "test");
    expect(await code(job({ serviceTypeId: s.id }))).toBe("INACTIVE");
  });
});

describe("scheduling", () => {
  it("schedules with a window of start + duration and records history", async () => {
    const t = await tech();
    const j = await job();
    await schedule(j.id, t, at(1), "test", NOW);
    const r = await row(j.id);
    expect(r.status).toBe("SCHEDULED");
    expect(r.startsAt?.toISOString()).toBe(at(1).toISOString());
    expect(r.endsAt?.toISOString()).toBe(at(2).toISOString());
    expect(r.events).toHaveLength(2);
  });
  it("parses Brussels wall time from the form", async () => {
    const t = await tech();
    const j = await job();
    await scheduleFromInput(j.id, t, "2040-02-01T10:00", "test", NOW); // winter: 09:00Z
    expect((await row(j.id)).startsAt?.toISOString()).toBe("2040-02-01T09:00:00.000Z");
    expect(await code(scheduleFromInput(j.id, t, "garbage", "test", NOW))).toBe("INVALID");
  });
  it("refuses past appointments, inactive technicians and unknown ids", async () => {
    const t = await tech();
    const j = await job();
    expect(await code(schedule(j.id, t, new Date("2039-01-01T09:00:00Z"), "test", NOW))).toBe("PAST");
    expect(await code(schedule(j.id, "nope", at(1), "test", NOW))).toBe("NOT_FOUND");
    await updateTechnician(t, { skills: "x", active: false }, "test");
    expect(await code(schedule(j.id, t, at(1), "test", NOW))).toBe("INACTIVE");
  });
  it("refuses overlapping appointments for one technician but allows back-to-back and other technicians", async () => {
    const t = await tech();
    const t2 = await tech();
    const a = await job();
    const b = await job();
    const c = await job();
    await schedule(a.id, t, at(3), "test", NOW); // 12:00-13:00Z
    expect(await code(schedule(b.id, t, at(3, 30), "test", NOW))).toBe("TECH_BUSY");
    await schedule(b.id, t, at(4), "test", NOW); // back to back is fine
    await schedule(c.id, t2, at(3), "test", NOW); // another technician is fine
    expect(await code(schedule(a.id, t, at(3, 15), "test", NOW))).toBe("TECH_BUSY"); // 12:15-13:15 clashes with b at 13:00
    await schedule(a.id, t, at(3), "test", NOW);
  });
  it("5 dispatchers booking the same slot at once: exactly one wins", async () => {
    const t = await tech();
    const jobs = await Promise.all([1, 2, 3, 4, 5].map(() => job()));
    const res = await Promise.all(jobs.map((j) => code(schedule(j.id, t, at(6), "test", NOW))));
    expect(res.filter((r) => r === "OK")).toHaveLength(1);
    expect(res.filter((r) => r === "TECH_BUSY")).toHaveLength(4);
  });
  it("the database itself refuses overlapping appointments (exclusion constraint)", async () => {
    const t = await tech();
    const a = await job();
    const b = await job();
    await schedule(a.id, t, at(8), "test", NOW);
    await db.job.update({ where: { id: b.id }, data: { status: "SCHEDULED", technicianId: t, startsAt: at(8, 30), endsAt: at(9, 30) } }).then(
      () => expect.unreachable("overlap was accepted"),
      (e) => expect(String(e.message ?? e)).toMatch(/job_no_overlap|exclusion|conflicting/i),
    );
  });
  it("a cancelled job frees the slot", async () => {
    const t = await tech();
    const a = await job();
    const b = await job();
    await schedule(a.id, t, at(10), "test", NOW);
    await step(a.id, "CANCELLED", "test", { reason: "Customer changed their mind", now: NOW });
    await schedule(b.id, t, at(10), "test", NOW);
  });
});

describe("the visit", () => {
  it("runs the whole workflow with history; only the assigned technician may act", async () => {
    const t = await tech();
    const other = await tech();
    const j = await job();
    await schedule(j.id, t, at(12), "test", NOW);
    expect(await code(step(j.id, "EN_ROUTE", "test", { actingTechId: other, now: NOW }))).toBe("WRONG_TECH");
    expect(await code(step(j.id, "ON_SITE", "test", { actingTechId: t, now: NOW }))).toBe("BAD_STATE"); // no skipping
    await step(j.id, "EN_ROUTE", "test", { actingTechId: t, now: NOW });
    await step(j.id, "ON_SITE", "test", { actingTechId: t, now: NOW });
    expect(await code(step(j.id, "COMPLETED", "test", { actingTechId: t, summary: "Replaced the pump and tested it", now: NOW }))).toBe("TASKS_OPEN");
    const tasks = (await row(j.id)).tasks;
    for (const task of tasks) await setTask(task.id, true, "test", t);
    expect(await code(step(j.id, "COMPLETED", "test", { actingTechId: t, summary: "ok", now: NOW }))).toBe("INVALID");
    await step(j.id, "COMPLETED", "test", { actingTechId: t, summary: "Replaced the pump and tested it", now: NOW });
    const r = await row(j.id);
    expect(r.status).toBe("COMPLETED");
    expect(r.completionSummary).toBe("Replaced the pump and tested it");
    expect(r.completedAt).not.toBeNull();
    expect(r.events.map((e) => e.toStatus).sort()).toEqual(["COMPLETED", "EN_ROUTE", "ON_SITE", "REQUESTED", "SCHEDULED"]);
    expect(await code(step(j.id, "CANCELLED", "test", { reason: "too late", now: NOW }))).toBe("BAD_STATE");
  });
  it("checklist ticks only on site and only by the assigned technician; ticks can be undone", async () => {
    const t = await tech();
    const other = await tech();
    const j = await job();
    await schedule(j.id, t, at(14), "test", NOW);
    const task = (await row(j.id)).tasks[0];
    expect(await code(setTask(task.id, true, "test", t))).toBe("BAD_STATE"); // not on site yet
    await step(j.id, "EN_ROUTE", "test", { actingTechId: t, now: NOW });
    await step(j.id, "ON_SITE", "test", { actingTechId: t, now: NOW });
    expect(await code(setTask(task.id, true, "test", other))).toBe("WRONG_TECH");
    await setTask(task.id, true, "test", t);
    expect((await db.jobTask.findUniqueOrThrow({ where: { id: task.id } })).done).toBe(true);
    await setTask(task.id, false, "test", t);
    expect((await db.jobTask.findUniqueOrThrow({ where: { id: task.id } })).done).toBe(false);
  });
  it("notes are validated and need an active visit; they stay internal", async () => {
    const t = await tech();
    const j = await job();
    expect(await code(addNote(j.id, "Gate code is 1234", "test"))).toBe("BAD_STATE"); // still REQUESTED
    await schedule(j.id, t, at(16), "test", NOW);
    expect(await code(addNote(j.id, "x", "test", t))).toBe("INVALID");
    await addNote(j.id, "Gate code is 1234", "test", t);
    const view = await trackView((await row(j.id)).token);
    expect(JSON.stringify(view)).not.toContain("1234");
    expect((await techJobs(t))[0].notes).toHaveLength(1);
  });
  it("photos: only real images up to 600 KB, only on site, at most 3", async () => {
    const t = await tech();
    const id = await toSite(t, at(18));
    expect(await code(addPhoto(id, new TextEncoder().encode("<svg onload=alert(1)>"), "test", t))).toBe("BAD_PHOTO");
    expect(await code(addPhoto(id, new Uint8Array(), "test", t))).toBe("BAD_PHOTO");
    const big = new Uint8Array(600 * 1024 + 1);
    big.set(PNG);
    expect(await code(addPhoto(id, big, "test", t))).toBe("BAD_PHOTO");
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => code(addPhoto(id, PNG, "test", t))));
    expect(results.filter((r) => r === "OK")).toHaveLength(3);
    expect(results.filter((r) => r === "TOO_MANY_PHOTOS")).toHaveLength(2);
    const early = await job();
    await schedule(early.id, t, at(20), "test", NOW);
    expect(await code(addPhoto(early.id, PNG, "test", t))).toBe("BAD_STATE");
  });
  it("cancelling needs a reason and is possible only until arrival", async () => {
    const t = await tech();
    const j = await job();
    expect(await code(step(j.id, "CANCELLED", "test", { now: NOW }))).toBe("INVALID");
    await schedule(j.id, t, at(22), "test", NOW);
    await step(j.id, "EN_ROUTE", "test", { actingTechId: t, now: NOW });
    await step(j.id, "CANCELLED", "test", { reason: "Customer not at home", now: NOW });
    expect((await row(j.id)).cancelReason).toBe("Customer not at home");
    const onSite = await toSite(await tech(), at(24));
    expect(await code(step(onSite, "CANCELLED", "test", { reason: "Too late now", now: NOW }))).toBe("BAD_STATE");
  });
  it("two simultaneous arrivals: exactly one succeeds", async () => {
    const t = await tech();
    const j = await job();
    await schedule(j.id, t, at(26), "test", NOW);
    await step(j.id, "EN_ROUTE", "test", { actingTechId: t, now: NOW });
    const res = await Promise.all([1, 2, 3].map(() => code(step(j.id, "ON_SITE", "test", { actingTechId: t, now: NOW }))));
    expect(res.filter((r) => r === "OK")).toHaveLength(1);
  });
});

describe("customer view and statistics", () => {
  it("shows status, window, technician first name and the summary, but nothing internal", async () => {
    const t = await createTechnician({ name: `Viewer ${tag} Smith`, skills: "" }, "test");
    techIds.push(t.id);
    const id = await toSite(t.id, at(28));
    const tasks = (await row(id)).tasks;
    for (const task of tasks) await setTask(task.id, true, "test", t.id);
    await addNote(id, "Customer has a dog", "test", t.id);
    await step(id, "COMPLETED", "test", { actingTechId: t.id, summary: "Everything works again", now: NOW });
    const v = await trackView((await row(id)).token);
    expect(v?.status).toBe("COMPLETED");
    expect(v?.technicianFirstName).toBe("Viewer");
    expect(v?.summary).toBe("Everything works again");
    expect(v?.tasksDone).toBe(3);
    expect(JSON.stringify(v)).not.toContain("dog");
    expect(JSON.stringify(v)).not.toContain("Smith");
    expect(await trackView("nope")).toBeNull();
  });
  it("counts open, unscheduled, completed and the rate", async () => {
    const before = await stats(NOW);
    const t = await tech();
    await job();
    const done = await toSite(t, at(30));
    for (const task of (await row(done)).tasks) await setTask(task.id, true, "test", t);
    await step(done, "COMPLETED", "test", { actingTechId: t, summary: "All finished here", now: NOW });
    const after = await stats(NOW);
    expect(after.unscheduled).toBe(before.unscheduled + 1);
    expect(after.open).toBe(before.open + 1);
    expect(after.completed).toBe(before.completed + 1);
  });
});

describe("setup", () => {
  it("validates services and technicians; deactivating a technician with appointments is refused", async () => {
    expect(await code(createServiceType({ name: "x", durationMin: 60, checklist: "Do it" }, "test"))).toBe("INVALID");
    expect(await code(createServiceType({ name: `Dur ${tag}`, durationMin: 5, checklist: "Do it" }, "test"))).toBe("INVALID");
    expect(await code(createServiceType({ name: `Chk ${tag}`, durationMin: 60, checklist: "" }, "test"))).toBe("INVALID");
    expect(await code(createServiceType({ name: `Test service ${tag}`, durationMin: 60, checklist: "Do it" }, "test"))).toBe("DUPLICATE");
    expect(await code(createTechnician({ name: "A", skills: "" }, "test"))).toBe("INVALID");
    const t = await tech();
    const j = await job();
    await schedule(j.id, t, at(32), "test", NOW);
    expect(await code(updateTechnician(t, { skills: "x", active: false }, "test"))).toBe("BAD_STATE");
  });
  it("new checklists apply to new jobs only", async () => {
    const before = await job();
    await updateServiceType(service, { durationMin: 60, checklist: "Only one task now", active: true }, "test");
    const after = await job();
    expect((await row(before.id)).tasks).toHaveLength(3);
    expect((await row(after.id)).tasks.map((x) => x.label)).toEqual(["Only one task now"]);
  });
});

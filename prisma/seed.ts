import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { windowEnd, type Status } from "../src/lib/rules";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });
const MIN = 60_000;

const services = [
  { name: "Boiler service", durationMin: 60, checklist: ["Check gas pressure", "Clean the burner", "Test safety valves", "Record readings"] },
  { name: "Leak repair", durationMin: 90, checklist: ["Locate the leak", "Shut off and drain the section", "Repair or replace the part", "Pressure test", "Clean up the area"] },
  { name: "Thermostat installation", durationMin: 45, checklist: ["Switch off power", "Mount and wire the thermostat", "Pair and test heating", "Show the customer how it works"] },
  { name: "Electrical safety check", durationMin: 120, checklist: ["Inspect the fuse board", "Test earth continuity", "Test the sockets", "Write the safety report"] },
];

async function main() {
  await db.activityLog.deleteMany();
  await db.jobEvent.deleteMany();
  await db.job.deleteMany();
  await db.technician.deleteMany();
  await db.serviceType.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@fieldops.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "dispatch@fieldops.demo", name: "Demo Dispatcher", passwordHash: hash, role: "STAFF" } });

  const st: Record<string, { id: string; name: string; durationMin: number; checklist: string[] }> = {};
  for (const s of services) st[s.name] = await db.serviceType.create({ data: s });

  const techSpecs: [string, string][] = [["Ilse Janssens", "Heating, boilers"], ["Omar Haddad", "Plumbing, leaks"], ["Pieter De Vos", "Electrics, smart home"]];
  const techs: { id: string; name: string }[] = [];
  for (const [i, [name, skills]] of techSpecs.entries()) {
    const u = await db.user.create({ data: { email: `tech${i + 1}@fieldops.demo`, name, passwordHash: hash, role: "TECH" } });
    techs.push({ id: (await db.technician.create({ data: { name, skills, userId: u.id } })).id, name });
  }

  const now = Date.now();
  const from = (m: number) => new Date(now + m * MIN);
  let n = 0;
  type Spec = { service: string; customer: string; status: Status; tech?: number; startMin?: number; done?: number; note?: string; summary?: string; reason?: string; photo?: boolean };
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
  const PATH: Status[] = ["REQUESTED", "SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED"];

  const mk = async (sp: Spec) => {
    n++;
    const s = st[sp.service];
    const start = sp.startMin === undefined ? null : from(sp.startMin);
    const end = start ? windowEnd(start, s.durationMin) : null;
    const created = from((sp.startMin ?? 0) - 24 * 60);
    const chain: Status[] = sp.status === "CANCELLED" ? ["REQUESTED", ...(sp.tech !== undefined ? (["SCHEDULED"] as Status[]) : []), "CANCELLED"] : PATH.slice(0, PATH.indexOf(sp.status) + 1);
    const job = await db.job.create({
      data: {
        token: randomBytes(18).toString("base64url"), customerName: sp.customer, customerEmail: `demo.customer${n}@example.com`,
        siteAddress: `${20 + n} Sample Street, Brussels`, description: sp.note ?? `${s.name}: demo request number ${n}`, serviceTypeId: s.id,
        status: sp.status, technicianId: sp.tech === undefined ? null : techs[sp.tech].id, startsAt: start, endsAt: end, createdAt: created,
        completionSummary: sp.summary ?? null, cancelReason: sp.reason ?? null, completedAt: sp.status === "COMPLETED" ? from((sp.startMin ?? 0) + s.durationMin) : null,
        tasks: { create: s.checklist.map((label, position) => ({ label, position, done: sp.status === "COMPLETED" || (sp.done !== undefined && position < sp.done) })) },
      },
    });
    for (const [i, to] of chain.entries()) {
      await db.jobEvent.create({ data: { jobId: job.id, fromStatus: i === 0 ? null : chain[i - 1], toStatus: to, actor: i === 0 ? "customer" : "dispatch@fieldops.demo", note: to === "COMPLETED" ? sp.summary : to === "CANCELLED" ? sp.reason : null, createdAt: new Date(created.getTime() + i * 5 * MIN) } });
    }
    if (sp.status === "ON_SITE") await db.jobNote.create({ data: { jobId: job.id, author: "tech", text: "Customer says it started after the last cold night." } });
    if (sp.photo) await db.jobPhoto.create({ data: { jobId: job.id, mime: "image/png", bytes: PNG, sizeBytes: PNG.length, author: "tech" } });
  };

  // Open work, relative to "now" (re-run the seed to refresh).
  await mk({ service: "Leak repair", customer: "Anna Vermeulen", status: "REQUESTED", note: "Water drips from the pipe under the kitchen sink" });
  await mk({ service: "Thermostat installation", customer: "Bram Claes", status: "REQUESTED", note: "Replace our old dial thermostat with a smart one" });
  await mk({ service: "Boiler service", customer: "Chloé Martin", status: "SCHEDULED", tech: 0, startMin: 60 });
  await mk({ service: "Electrical safety check", customer: "David Peeters", status: "SCHEDULED", tech: 2, startMin: 180 });
  await mk({ service: "Leak repair", customer: "Eva Lambert", status: "SCHEDULED", tech: 1, startMin: 24 * 60 + 60 });
  await mk({ service: "Boiler service", customer: "Fatima El Amrani", status: "SCHEDULED", tech: 0, startMin: -240 }); // overdue: window ended, technician never set off
  await mk({ service: "Thermostat installation", customer: "Gert Willems", status: "EN_ROUTE", tech: 2, startMin: -5 });
  await mk({ service: "Leak repair", customer: "Hanne Jacobs", status: "ON_SITE", tech: 1, startMin: -20, done: 2, note: "Radiator valve leaks when the heating is on", photo: true });
  // Finished work.
  await mk({ service: "Boiler service", customer: "Ines Dupont", status: "COMPLETED", tech: 0, startMin: -26 * 60, summary: "Serviced the boiler, replaced one gasket, all readings normal." });
  await mk({ service: "Electrical safety check", customer: "Jonas Mertens", status: "COMPLETED", tech: 2, startMin: -50 * 60, summary: "Fuse board and sockets tested, one loose socket fixed, report sent." });
  await mk({ service: "Leak repair", customer: "Karin Smets", status: "CANCELLED", tech: 1, startMin: 48 * 60, reason: "Customer fixed it themselves" });

  console.log(`Seeded: ${services.length} services, ${techs.length} technicians, ${n} jobs in every state. Logins: owner@fieldops.demo / dispatch@fieldops.demo / tech1@fieldops.demo (Ilse) / tech2@fieldops.demo (Omar) / tech3@fieldops.demo (Pieter), password demo1234. Locations are plain addresses; nothing is tracked.`);
}

main().finally(() => db.$disconnect());

import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { ROUTE_POINTS, estimateWindow, haversineKm, simulatedPoint, type Status } from "../src/lib/rules";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const zones = [
  { name: "Centre", fee: 450, lat: 50.8466, lon: 4.3528 },
  { name: "North", fee: 600, lat: 50.88, lon: 4.36 },
  { name: "South", fee: 600, lat: 50.815, lon: 4.34 },
  { name: "East", fee: 650, lat: 50.845, lon: 4.41 },
  { name: "West", fee: 650, lat: 50.85, lon: 4.29 },
];
const MIN = 60_000;

async function main() {
  await db.activityLog.deleteMany();
  await db.deliveryEvent.deleteMany();
  await db.delivery.deleteMany();
  await db.driver.deleteMany();
  await db.zone.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@deliverydesk.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "dispatch@deliverydesk.demo", name: "Demo Dispatcher", passwordHash: hash, role: "STAFF" } });
  const s = await db.setting.create({ data: { id: 1 } });

  const z: Record<string, { id: string; fee: number; lat: number; lon: number }> = {};
  for (const x of zones) z[x.name] = { id: (await db.zone.create({ data: { name: x.name, feeCents: x.fee, lat: x.lat, lon: x.lon } })).id, fee: x.fee, lat: x.lat, lon: x.lon };

  const drivers: { id: string; name: string }[] = [];
  const driverSpecs: [string, string, number][] = [["Sam Verbeek", "Cargo bike", 2], ["Noor Aziz", "Electric van", 4], ["Lars Peeters", "Scooter", 3]];
  for (const [i, [name, vehicle, cap]] of driverSpecs.entries()) {
    const u = await db.user.create({ data: { email: `driver${i + 1}@deliverydesk.demo`, name, passwordHash: hash, role: "DRIVER" } });
    drivers.push({ id: (await db.driver.create({ data: { name, vehicle, capacity: cap, userId: u.id } })).id, name });
  }

  const now = Date.now();
  const ago = (m: number) => new Date(now - m * MIN);
  let n = 0;
  type Spec = { zone: string; customer: string; status: Status; driver?: number; createdMinAgo: number; pos?: number; recipient?: string; fail?: string; note?: string };
  const mk = async (sp: Spec) => {
    n++;
    const zone = z[sp.zone];
    const pickupAddress = `${10 + n} Depot Avenue, Brussels`;
    const dropAddress = `${20 + n} ${sp.zone} Street, Brussels`;
    const pickup = simulatedPoint(pickupAddress, { lat: s.depotLat, lon: s.depotLon }, 1);
    const drop = simulatedPoint(dropAddress, { lat: zone.lat, lon: zone.lon }, 1.5);
    const km = Math.round(haversineKm(pickup, drop) * 100) / 100;
    const created = ago(sp.createdMinAgo);
    const w = estimateWindow(created, km, s.speedKmh, s.bufferMinutes, s.windowMinutes);
    const path: Status[] = ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"];
    const chain: Status[] = sp.status === "CANCELLED" ? ["PENDING", "ASSIGNED"] : sp.status === "DELIVERED" ? [...path, "DELIVERED"] : sp.status === "FAILED" ? [...path, "FAILED"] : sp.status === "RETURNED" ? [...path, "FAILED", "RETURNED"] : path.slice(0, path.indexOf(sp.status) + 1);
    const full = sp.status === "CANCELLED" ? [...chain, "CANCELLED" as Status] : chain;
    const d = await db.delivery.create({
      data: {
        token: randomBytes(18).toString("base64url"), customerName: sp.customer, customerEmail: `demo.customer${n}@example.com`, pickupAddress, dropAddress, note: sp.note ?? null,
        zoneId: zone.id, feeCents: zone.fee, pickupLat: pickup.lat, pickupLon: pickup.lon, dropLat: drop.lat, dropLon: drop.lon, distanceKm: km, status: sp.status,
        driverId: sp.driver == null ? null : drivers[sp.driver].id, windowStart: w.start, windowEnd: w.end,
        positionIndex: sp.status === "DELIVERED" || sp.status === "FAILED" || sp.status === "RETURNED" ? ROUTE_POINTS - 1 : sp.pos ?? 0, recipientName: sp.recipient ?? null, failReason: sp.fail ?? null, createdAt: created,
        events: { create: full.map((to, i) => ({ fromStatus: i === 0 ? null : full[i - 1], toStatus: to, actor: i === 0 ? "customer" : i === 1 ? "dispatch@deliverydesk.demo" : drivers[sp.driver ?? 0].name, note: to === "DELIVERED" ? `Received by ${sp.recipient}` : to === "FAILED" ? sp.fail : null, createdAt: new Date(created.getTime() + i * 4 * MIN) })) },
      },
    });
    return d;
  };

  await mk({ zone: "Centre", customer: "Maya Peeters", status: "PENDING", createdMinAgo: 4, note: "Fragile: glass" });
  await mk({ zone: "North", customer: "Jonas Willems", status: "PENDING", createdMinAgo: 2 });
  await mk({ zone: "East", customer: "Eline Maes", status: "ASSIGNED", driver: 1, createdMinAgo: 9 });
  await mk({ zone: "Centre", customer: "Ravi Patel", status: "ACCEPTED", driver: 2, createdMinAgo: 14 });
  await mk({ zone: "South", customer: "Chloé Martin", status: "PICKED_UP", driver: 1, createdMinAgo: 22 });
  await mk({ zone: "West", customer: "Dirk Janssens", status: "IN_TRANSIT", driver: 0, pos: 2, createdMinAgo: 30 });
  await mk({ zone: "North", customer: "Fatima Zahra", status: "IN_TRANSIT", driver: 1, pos: 4, createdMinAgo: 95 }); // late: its window has passed
  await mk({ zone: "Centre", customer: "Tom De Smet", status: "DELIVERED", driver: 1, createdMinAgo: 150, recipient: "Tom De Smet" });
  await mk({ zone: "East", customer: "Ines Claes", status: "DELIVERED", driver: 2, createdMinAgo: 260, recipient: "Neighbour (no. 22)" });
  await mk({ zone: "South", customer: "Pablo Ruiz", status: "DELIVERED", driver: 0, createdMinAgo: 24 * 60 + 40, recipient: "Pablo Ruiz" });
  await mk({ zone: "North", customer: "Sofie Hermans", status: "FAILED", driver: 2, createdMinAgo: 60, fail: "Nobody home" });
  await mk({ zone: "West", customer: "Karim Bensaid", status: "RETURNED", driver: 0, createdMinAgo: 2 * 24 * 60, fail: "Address not found" });
  await mk({ zone: "Centre", customer: "Anna Vermeer", status: "CANCELLED", driver: 1, createdMinAgo: 180 });

  console.log(`Seeded: ${zones.length} zones, ${drivers.length} drivers, ${n} deliveries in every state. Logins: owner@deliverydesk.demo / dispatch@deliverydesk.demo / driver1@deliverydesk.demo (Sam) / driver2@deliverydesk.demo (Noor) / driver3@deliverydesk.demo (Lars), password demo1234. All coordinates are simulated.`);
}

main().finally(() => db.$disconnect());

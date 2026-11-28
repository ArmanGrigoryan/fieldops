import "dotenv/config";
import pg from "pg";

/** Removes the jobs, technicians and services an e2e run created (tasks, notes, photos and events cascade). */
export async function cleanup() {
  const c = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(`delete from "Job" where "customerName" like 'E2E%'`);
    await c.query(`delete from "Technician" where name like 'E2E%'`);
    await c.query(`delete from "ServiceType" where name like 'E2E%'`);
  } finally {
    await c.end();
  }
}

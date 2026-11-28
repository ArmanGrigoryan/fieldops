"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { FieldError, addNote, addPhoto, setTask, step } from "@/lib/fieldops";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Runs a technician action as the logged-in technician: the service refuses jobs that belong to someone else. */
async function run(lang: string, fn: (actor: string, techId: string) => Promise<unknown>) {
  const user = await requireUser(lang, ["TECH"]);
  const tech = await db.technician.findUnique({ where: { userId: user.id } });
  if (!tech) redirect(`/${lang}/tech?err=NOT_FOUND`);
  try {
    await fn(`${tech.name} (technician)`, tech.id);
  } catch (e) {
    if (e instanceof FieldError) redirect(`/${lang}/tech?err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/tech?ok=1`);
}

export async function startAction(lang: string, id: string) {
  await run(lang, (a, t) => step(id, "EN_ROUTE", a, { actingTechId: t }));
}
export async function arriveAction(lang: string, id: string) {
  await run(lang, (a, t) => step(id, "ON_SITE", a, { actingTechId: t }));
}
export async function taskAction(lang: string, taskId: string, done: boolean) {
  await run(lang, (a, t) => setTask(taskId, done, a, t));
}
export async function noteAction(lang: string, id: string, fd: FormData) {
  await run(lang, (a, t) => addNote(id, str(fd, "text"), a, t));
}
export async function photoAction(lang: string, id: string, fd: FormData) {
  const file = fd.get("photo");
  await run(lang, async (a, t) => {
    if (!(file instanceof File) || file.size === 0) throw new FieldError("BAD_PHOTO");
    if (file.size > 600 * 1024) throw new FieldError("BAD_PHOTO"); // checked again on the bytes in the service
    await addPhoto(id, new Uint8Array(await file.arrayBuffer()), a, t);
  });
}
export async function completeAction(lang: string, id: string, fd: FormData) {
  await run(lang, (a, t) => step(id, "COMPLETED", a, { actingTechId: t, summary: str(fd, "summary") }));
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, type Role } from "@/lib/session";
import { FieldError, addNote, createJob, createServiceType, createTechnician, scheduleFromInput, step, updateServiceType, updateTechnician } from "@/lib/fieldops";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => Number(fd.get(k));

/** Runs a service call; a FieldError becomes a code in the URL so the page shows a translated message. */
async function run(lang: string, path: string, roles: Role[] | undefined, fn: (actor: string) => Promise<unknown>) {
  const user = await requireUser(lang, roles);
  const sep = path.includes("?") ? "&" : "?";
  try {
    await fn(user.email);
  } catch (e) {
    if (e instanceof FieldError) redirect(`/${lang}/admin${path}${sep}err=${e.code}${e.detail ? `&sku=${encodeURIComponent(e.detail)}` : ""}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${path}${sep}ok=1`);
}

const detail = (id: string) => `/jobs/${id}`;

export async function createJobAction(lang: string, fd: FormData) {
  const user = await requireUser(lang);
  let id = "";
  try {
    id = (await createJob({ customerName: str(fd, "name"), customerEmail: str(fd, "email"), siteAddress: str(fd, "address"), description: str(fd, "description"), serviceTypeId: str(fd, "service"), locale: "en" }, user.email)).id;
  } catch (e) {
    if (e instanceof FieldError) redirect(`/${lang}/admin/jobs?err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${detail(id)}?ok=1`);
}

export async function scheduleAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => scheduleFromInput(id, str(fd, "technician"), str(fd, "start"), a));
}
export async function cancelAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => step(id, "CANCELLED", a, { reason: str(fd, "reason") }));
}
export async function noteAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => addNote(id, str(fd, "text"), a));
}

// ---- Owner only ----

export async function createTechnicianAction(lang: string, fd: FormData) {
  await run(lang, "/technicians", ["OWNER"], (a) => createTechnician({ name: str(fd, "name"), skills: str(fd, "skills") }, a));
}
export async function updateTechnicianAction(lang: string, id: string, fd: FormData) {
  await run(lang, "/technicians", ["OWNER"], (a) => updateTechnician(id, { skills: str(fd, "skills"), active: fd.get("active") === "on" }, a));
}
export async function createServiceAction(lang: string, fd: FormData) {
  await run(lang, "/services", ["OWNER"], (a) => createServiceType({ name: str(fd, "name"), durationMin: num(fd, "duration"), checklist: String(fd.get("checklist") ?? "") }, a));
}
export async function updateServiceAction(lang: string, id: string, fd: FormData) {
  await run(lang, "/services", ["OWNER"], (a) => updateServiceType(id, { durationMin: num(fd, "duration"), checklist: String(fd.get("checklist") ?? ""), active: fd.get("active") === "on" }, a));
}

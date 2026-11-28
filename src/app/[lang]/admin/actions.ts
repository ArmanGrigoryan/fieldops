"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, type Role } from "@/lib/session";
import { DeliveryError, accept, advancePosition, assign, cancel, createDelivery, createDriver, createZone, deliver, fail, markReturned, pickUp, startTransit, updateDriver, updateZone } from "@/lib/delivery";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => Number(fd.get(k));
const cents = (fd: FormData, k: string) => Math.round(Number(fd.get(k)) * 100);

/** Runs a service call; a DeliveryError becomes a code in the URL so the page shows a translated message. */
async function run(lang: string, path: string, roles: Role[] | undefined, fn: (actor: string) => Promise<unknown>) {
  const user = await requireUser(lang, roles);
  const sep = path.includes("?") ? "&" : "?";
  try {
    await fn(user.email);
  } catch (e) {
    if (e instanceof DeliveryError) redirect(`/${lang}/admin${path}${sep}err=${e.code}${e.detail ? `&sku=${encodeURIComponent(e.detail)}` : ""}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${path}${sep}ok=1`);
}

const detail = (id: string) => `/deliveries/${id}`;

export async function createDeliveryAction(lang: string, fd: FormData) {
  const user = await requireUser(lang);
  let id = "";
  try {
    id = (await createDelivery({ customerName: str(fd, "name"), customerEmail: str(fd, "email"), pickupAddress: str(fd, "pickup"), dropAddress: str(fd, "drop"), zoneId: str(fd, "zone"), note: str(fd, "note") || undefined, locale: "en" }, user.email)).id;
  } catch (e) {
    if (e instanceof DeliveryError) redirect(`/${lang}/admin/deliveries?err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${detail(id)}?ok=1`);
}

export async function assignAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => assign(id, str(fd, "driver"), a));
}
export async function acceptAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => accept(id, a));
}
export async function pickUpAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => pickUp(id, a));
}
export async function startAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => startTransit(id, a));
}
export async function simulateAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => advancePosition(id, a));
}
export async function deliverAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => deliver(id, str(fd, "recipient"), a));
}
export async function failAction(lang: string, id: string, fd: FormData) {
  await run(lang, detail(id), undefined, (a) => fail(id, str(fd, "reason"), a));
}
export async function returnedAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => markReturned(id, a));
}
export async function cancelAction(lang: string, id: string) {
  await run(lang, detail(id), undefined, (a) => cancel(id, a));
}

// ---- Owner only ----

export async function createZoneAction(lang: string, fd: FormData) {
  await run(lang, "/zones", ["OWNER"], (a) => createZone({ name: str(fd, "name"), feeCents: cents(fd, "fee"), lat: num(fd, "lat"), lon: num(fd, "lon") }, a));
}
export async function updateZoneAction(lang: string, id: string, fd: FormData) {
  await run(lang, "/zones", ["OWNER"], (a) => updateZone(id, { feeCents: cents(fd, "fee"), active: fd.get("active") === "on" }, a));
}
export async function createDriverAction(lang: string, fd: FormData) {
  await run(lang, "/drivers", ["OWNER"], (a) => createDriver({ name: str(fd, "name"), vehicle: str(fd, "vehicle"), capacity: num(fd, "capacity") }, a));
}
export async function updateDriverAction(lang: string, id: string, fd: FormData) {
  await run(lang, "/drivers", ["OWNER"], (a) => updateDriver(id, { capacity: num(fd, "capacity"), active: fd.get("active") === "on" }, a));
}

"use server";

import { redirect } from "next/navigation";
import { DeliveryError, createDelivery } from "@/lib/delivery";

export type RequestState = { error?: string } | null;

export async function requestAction(lang: string, _prev: RequestState, fd: FormData): Promise<RequestState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const l = lang === "nl" || lang === "fr" ? lang : "en";
  let token: string;
  try {
    const d = await createDelivery({ customerName: s("name"), customerEmail: s("email"), pickupAddress: s("pickup"), dropAddress: s("drop"), zoneId: s("zone"), note: s("note") || undefined, locale: l });
    token = d.token;
  } catch (e) {
    if (e instanceof DeliveryError) return { error: e.code };
    throw e;
  }
  redirect(`/${l}/track/${token}?new=1`);
}

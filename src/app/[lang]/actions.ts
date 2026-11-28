"use server";

import { redirect } from "next/navigation";
import { FieldError, createJob } from "@/lib/fieldops";

export type RequestState = { error?: string } | null;

export async function requestAction(lang: string, _prev: RequestState, fd: FormData): Promise<RequestState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const l = lang === "nl" || lang === "fr" ? lang : "en";
  let token: string;
  try {
    const j = await createJob({ customerName: s("name"), customerEmail: s("email"), siteAddress: s("address"), description: s("description"), serviceTypeId: s("service"), locale: l });
    token = j.token;
  } catch (e) {
    if (e instanceof FieldError) return { error: e.code };
    throw e;
  }
  redirect(`/${l}/track/${token}?new=1`);
}

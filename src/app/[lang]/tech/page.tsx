import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { arriveAction, completeAction, noteAction, photoAction, startAction, taskAction } from "./actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Flash } from "@/components/Flash";
import { NoteDraft, OfflineBanner } from "@/components/NoteDraft";
import { db } from "@/lib/db";
import { techJobs } from "@/lib/fieldops";
import { MAX_PHOTOS } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { signOut } from "@/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Technician", robots: { index: false, follow: false } };

const clock = (d: Date, lang: string) => new Intl.DateTimeFormat(`${lang}-BE`, { timeStyle: "short", dateStyle: "short", timeZone: "Europe/Brussels" }).format(d);

/** The technician's mobile view: big buttons, the checklist, notes, optional photos. Status buttons are pressed by hand; nothing is tracked. */
export default async function TechPage({ params, searchParams }: PageProps<"/[lang]/tech">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  if (user.role !== "TECH") redirect(`/${lang}/admin`);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.tech;
  const tech = await db.technician.findUnique({ where: { userId: user.id } });
  const jobs = tech ? await techJobs(tech.id) : [];
  async function out() {
    "use server";
    await signOut({ redirectTo: `/${lang}/login` });
  }
  return (
    <div className="mx-auto max-w-md px-3 py-6" data-testid="tech">
      <AutoRefresh seconds={20} />
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{tech ? t.hello.replace("{name}", tech.name.split(" ")[0]) : t.title}</h1>
        <form action={out}><button className="underline">{d.admin.nav.signOut}</button></form>
      </div>
      <div className="mt-2 grid gap-1"><OfflineBanner text={t.offline} /></div>
      <Flash sp={sp} errors={d.admin.errors} ok={t.done} />
      <p className="mt-1 text-xs text-muted">{t.connectivity}</p>
      <p className="text-xs text-muted">{t.locationNote}</p>
      {!tech ? <p className="err mt-4">{t.noProfile}</p> : jobs.length === 0 ? <p className="mt-6 text-lg text-muted" data-testid="no-jobs">{t.none}</p> : null}

      <ul className="mt-4 grid gap-4">
        {jobs.map((j) => (
          <li key={j.id} className="card" data-testid="job" data-job={j.jobNo} data-status={j.status}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-2xl font-bold">#{j.jobNo}</p>
              <span className="rounded bg-white px-2 py-1 text-sm font-semibold" data-testid="job-status">{d.track.steps[j.status]}</span>
            </div>
            <p className="mt-1 font-semibold">{j.serviceType.name}</p>
            <p className="mt-1 text-sm"><strong>{t.address}:</strong> {j.siteAddress}</p>
            <p className="text-sm"><strong>{t.description}:</strong> {j.description}</p>
            {j.startsAt && j.endsAt && <p className="text-sm text-muted">{t.window}: {clock(j.startsAt, lang)} – {clock(j.endsAt, lang).slice(-5)}</p>}

            <div className="mt-3 grid gap-2">
              {j.status === "SCHEDULED" && <form action={startAction.bind(null, lang, j.id)}><button className="btn w-full !min-h-14 text-lg" data-testid="start">{t.start}</button></form>}
              {j.status === "EN_ROUTE" && <form action={arriveAction.bind(null, lang, j.id)}><button className="btn w-full !min-h-14 text-lg" data-testid="arrive">{t.arrive}</button></form>}
            </div>

            {j.status === "ON_SITE" && (
              <>
                <h2 className="mt-4 text-lg font-bold">{t.checklist}</h2>
                <ul className="mt-1 grid gap-2" data-testid="checklist">
                  {j.tasks.map((k) => (
                    <li key={k.id}>
                      <form action={taskAction.bind(null, lang, k.id, !k.done)}>
                        <button className={`field text-left ${k.done ? "bg-green-50 line-through" : ""}`} role="checkbox" aria-checked={k.done} data-testid="task" data-done={k.done ? "1" : "0"}>
                          <span aria-hidden>{k.done ? "☑" : "☐"}</span> {k.label}
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {(j.status === "SCHEDULED" || j.status === "EN_ROUTE" || j.status === "ON_SITE") && (
              <div className="mt-4">
                <h2 className="text-lg font-bold">{t.notes}</h2>
                {j.notes.length > 0 && <ul className="mt-1 grid gap-1 text-sm" data-testid="notes">{j.notes.map((n) => <li key={n.id}>{n.text}</li>)}</ul>}
                <div className="mt-2"><NoteDraft jobId={j.id} action={noteAction.bind(null, lang, j.id)} label={t.notes} placeholder={t.notePlaceholder} submit={t.addNote} hint={t.draftKept} offlineText={t.offline} /></div>
              </div>
            )}

            {j.status === "ON_SITE" && (
              <>
                <div className="mt-4">
                  <h2 className="text-lg font-bold">{t.photos} <span className="text-sm font-normal text-muted" data-testid="photo-count">{j.photos.length}/{MAX_PHOTOS}</span></h2>
                  {j.photos.length < MAX_PHOTOS && (
                    <form action={photoAction.bind(null, lang, j.id)} className="mt-1 grid gap-2" aria-label={t.addPhoto}>
                      <label className="label" htmlFor={`ph-${j.id}`}>{t.photoLabel}</label>
                      <input id={`ph-${j.id}`} name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="field" required data-testid="photo-input" />
                      <p className="text-xs text-muted">{t.photoHint}</p>
                      <button className="btn btn-ghost" data-testid="photo-submit">{t.addPhoto}</button>
                    </form>
                  )}
                </div>
                <form action={completeAction.bind(null, lang, j.id)} className="mt-4 grid gap-2" aria-label={t.complete}>
                  <label className="label" htmlFor={`sum-${j.id}`}>{t.summary}</label>
                  <textarea id={`sum-${j.id}`} name="summary" rows={3} className="field" required minLength={10} maxLength={600} data-testid="summary" />
                  <p className="text-xs text-muted">{t.notYet}</p>
                  <button className="btn w-full !min-h-14 text-lg" data-testid="complete">{t.complete}</button>
                </form>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

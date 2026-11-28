import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { trackView } from "@/lib/fieldops";
import { isOverdue } from "@/lib/rules";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const STEPS = ["REQUESTED", "SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED"] as const;
const clock = (d: Date, lang: string) => new Intl.DateTimeFormat(`${lang}-BE`, { timeStyle: "short", dateStyle: "short", timeZone: "Europe/Brussels" }).format(d);

/** The customer's private progress page: status, appointment window, technician first name and what was done. No locations, notes or photos. */
export default async function Track({ params, searchParams }: PageProps<"/[lang]/track/[token]">) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.track;
  const v = await trackView(token);
  if (!v) notFound();
  const idx = STEPS.indexOf(v.status as (typeof STEPS)[number]);
  const overdue = isOverdue(v.endsAt, v.status, new Date());
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <AutoRefresh seconds={5} />
      <h1 className="text-4xl font-bold">{t.title}</h1>
      {sp.new && <p className="mt-3 text-lg text-ok" role="status">{t.thanks}</p>}
      <div className="card mt-6 grid gap-1">
        <p><strong>#{v.jobNo}</strong> · <span className="font-semibold" data-testid="track-status">{t.steps[v.status]}</span></p>
        <p>{t.service}: {v.serviceName}</p>
        <p>{t.address}: {v.siteAddress}</p>
        <p>{t.description}: {v.description}</p>
        {v.startsAt && v.endsAt && v.status !== "CANCELLED" ? (
          <>
            <p data-testid="track-window">{t.window.replace("{from}", clock(v.startsAt, lang)).replace("{to}", clock(v.endsAt, lang))}</p>
            <p className="text-sm text-muted">{t.windowNote}</p>
          </>
        ) : v.status === "REQUESTED" ? <p data-testid="track-nowindow">{t.noWindow}</p> : null}
        {overdue && <p className="font-semibold text-danger" data-testid="track-overdue">{t.overdue}</p>}
        <p data-testid="track-tech">{v.technicianFirstName ? t.technician.replace("{name}", v.technicianFirstName) : t.noTechnician}</p>
        {v.tasksTotal > 0 && v.status !== "CANCELLED" && <p data-testid="track-tasks">{t.checklist.replace("{done}", String(v.tasksDone)).replace("{total}", String(v.tasksTotal))}</p>}
      </div>

      {v.status === "COMPLETED" && v.summary && (
        <section className="card mt-4" aria-label={t.summary}>
          <h2 className="text-xl font-bold">{t.summary}</h2>
          <p className="mt-1" data-testid="track-summary">{v.summary}</p>
        </section>
      )}

      {v.status === "CANCELLED" ? (
        <p className="mt-4 font-semibold text-danger" data-testid="track-cancelled">{t.cancelled.replace("{reason}", v.cancelReason ?? "")}</p>
      ) : (
        <ol className="mt-6 grid gap-2" data-testid="steps">
          {STEPS.map((s, i) => (
            <li key={s} className={`flex items-center gap-3 rounded border px-3 py-2 ${i === idx ? "border-brass bg-white font-bold" : "border-line"} ${i > idx ? "text-muted" : ""}`} data-state={i < idx ? "done" : i === idx ? "current" : "todo"} aria-current={i === idx ? "step" : undefined}>
              <span aria-hidden>{i < idx ? "✓" : i === idx ? "●" : "○"}</span>{t.steps[s]}
            </li>
          ))}
        </ol>
      )}

      <h2 className="mt-8 text-xl font-bold">{t.history}</h2>
      <ul className="mt-2 grid gap-1 text-sm" data-testid="history">
        {v.events.map((e) => <li key={e.id}><time dateTime={e.at.toISOString()}>{clock(e.at, lang)}</time> · {t.steps[e.toStatus]}</li>)}
      </ul>
      <p className="mt-6 text-sm text-muted" data-testid="location-note">{t.locationNote}</p>
      <p className="mt-2 text-sm text-muted">{t.keep} <span className="break-all font-mono">/{lang}/track/{token}</span></p>
      <p className="mt-1 text-sm text-muted">{t.demoNote}</p>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../../dictionaries";
import { cancelAction, noteAction, scheduleAction } from "../../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { brusselsInput, canCancel, canNote, canSchedule, type Status } from "@/lib/rules";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeStyle: "medium", dateStyle: "short", timeZone: "Europe/Brussels" }).format(d);

export default async function JobPage({ params, searchParams }: PageProps<"/[lang]/admin/jobs/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.detail;
  const x = await db.job.findUnique({
    where: { id },
    include: { serviceType: true, technician: true, tasks: { orderBy: { position: "asc" } }, notes: { orderBy: { createdAt: "desc" } }, photos: { select: { id: true, sizeBytes: true, createdAt: true }, orderBy: { createdAt: "asc" } }, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!x) notFound();
  const techs = await db.technician.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const status = x.status as Status;
  return (
    <div>
      <AutoRefresh seconds={10} />
      <p className="mb-2"><Link className="underline" href={`/${lang}/admin/jobs`}>← {t.back}</Link></p>
      <h1 className="text-3xl font-bold">{t.title} #{x.jobNo}</h1>
      <p className="mt-1 font-semibold" data-testid="job-status">{d.track.steps[x.status]}</p>
      <Flash sp={sp} errors={d.admin.errors} ok={t.done} />
      <div className="card mt-4 grid gap-1 text-sm">
        <p>{d.admin.jobs.customer}: <strong>{x.customerName}</strong> · {x.customerEmail}</p>
        <p>{d.admin.jobs.service}: {x.serviceType.name} · {t.duration}: {x.serviceType.durationMin} min</p>
        <p>{t.site}: {x.siteAddress}</p>
        <p>{d.home.description}: {x.description}</p>
        {x.startsAt && x.endsAt && <p data-testid="appointment">{t.scheduleTitle}: {clock(x.startsAt)} – {clock(x.endsAt).slice(-8)}</p>}
        {x.completionSummary && <p className="text-ok" data-testid="summary">{t.summary}: {x.completionSummary}</p>}
        {x.cancelReason && <p className="text-danger">{x.cancelReason}</p>}
      </div>

      <h2 className="mt-6 text-xl font-bold">{t.scheduleTitle}: <span data-testid="assigned-tech">{x.technician?.name ?? d.admin.jobs.unassigned}</span></h2>
      {canSchedule(status) && (
        <form action={scheduleAction.bind(null, lang, x.id)} className="mt-2 flex flex-wrap items-end gap-2" aria-label={t.scheduleTitle}>
          <div><label className="label" htmlFor="technician">{t.technician}</label>
            <select id="technician" name="technician" className="field" defaultValue={x.technicianId ?? undefined}>{techs.map((tc) => <option key={tc.id} value={tc.id}>{tc.name} ({tc.skills})</option>)}</select></div>
          <div><label className="label" htmlFor="start">{t.start}</label>
            <input id="start" name="start" type="datetime-local" className="field" required defaultValue={x.startsAt ? brusselsInput(x.startsAt) : undefined} /></div>
          <button className="btn" data-testid="schedule">{status === "SCHEDULED" ? t.reschedule : t.schedule}</button>
          <p className="w-full text-xs text-muted">{t.startHelp}</p>
        </form>
      )}

      {canCancel(status) && (
        <form action={cancelAction.bind(null, lang, x.id)} className="mt-4 flex flex-wrap items-end gap-2" aria-label={t.cancel}>
          <div><label className="label" htmlFor="reason">{t.reason}</label><input id="reason" name="reason" className="field w-64" required minLength={3} maxLength={160} /></div>
          <button className="btn btn-danger" data-testid="cancel">{t.cancel}</button>
        </form>
      )}

      <h2 className="mt-6 text-xl font-bold">{t.checklist} <span className="text-sm font-normal text-muted" data-testid="task-count">{x.tasks.filter((k) => k.done).length}/{x.tasks.length}</span></h2>
      <ul className="mt-1 grid gap-1 text-sm" data-testid="tasks">
        {x.tasks.map((k) => <li key={k.id} data-done={k.done ? "1" : "0"}><span aria-hidden>{k.done ? "☑" : "☐"}</span> {k.label}</li>)}
      </ul>

      <h2 className="mt-6 text-xl font-bold">{t.notes}</h2>
      {x.notes.length === 0 ? <p className="text-sm text-muted">{t.noNotes}</p> : (
        <ul className="mt-1 grid gap-1 text-sm" data-testid="notes">{x.notes.map((n) => <li key={n.id}><time dateTime={n.createdAt.toISOString()}>{clock(n.createdAt)}</time> · {n.author} · {n.text}</li>)}</ul>
      )}
      {canNote(status) && (
        <form action={noteAction.bind(null, lang, x.id)} className="mt-2 flex flex-wrap items-end gap-2" aria-label={t.addNote}>
          <div className="min-w-64 flex-1"><label className="label" htmlFor="text">{t.notes}</label><input id="text" name="text" className="field" required minLength={2} maxLength={500} /></div>
          <button className="btn btn-ghost" data-testid="add-note">{t.addNote}</button>
        </form>
      )}

      <h2 className="mt-6 text-xl font-bold">{t.photos}</h2>
      {x.photos.length === 0 ? <p className="text-sm text-muted">{t.noPhotos}</p> : (
        <ul className="mt-2 flex flex-wrap gap-3" data-testid="photos">
          {x.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element -- private, session-protected image route
            <li key={p.id}><a href={`/api/photo/${p.id}`} target="_blank" rel="noreferrer"><img src={`/api/photo/${p.id}`} alt={`${t.photos} ${p.id.slice(-4)}`} className="h-24 w-24 rounded border border-line object-cover" /></a></li>
          ))}
        </ul>
      )}

      <h2 className="mt-6 text-xl font-bold">{t.history}</h2>
      <ul className="mt-2 grid gap-1 text-sm" data-testid="history">
        {x.events.map((e) => <li key={e.id}><time dateTime={e.createdAt.toISOString()}>{clock(e.createdAt)}</time> · {d.track.steps[e.toStatus]} · {e.actor}{e.note ? ` – ${e.note}` : ""}</li>)}
      </ul>
      <p className="mt-4"><Link className="underline" href={`/${lang}/track/${x.token}`}>{t.track}</Link></p>
    </div>
  );
}

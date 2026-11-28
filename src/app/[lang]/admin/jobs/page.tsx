import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createJobAction } from "../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { isOverdue, type Status } from "@/lib/rules";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const STATUSES = ["REQUESTED", "SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED", "CANCELLED"] as const;
const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeStyle: "short", dateStyle: "short", timeZone: "Europe/Brussels" }).format(d);

export default async function Jobs({ params, searchParams }: PageProps<"/[lang]/admin/jobs">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const d = await getDictionary(lang);
  const t = d.admin.jobs;
  const [rows, services] = await Promise.all([
    db.job.findMany({ where: status ? { status } : {}, include: { serviceType: true, technician: { select: { name: true } } }, orderBy: { jobNo: "desc" }, take: 100 }),
    db.serviceType.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const now = new Date();
  return (
    <div>
      <AutoRefresh seconds={12} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.detail.done} />
      <form action={createJobAction.bind(null, lang)} className="card mt-4 grid gap-3 md:grid-cols-3" aria-label={t.new}>
        <h2 className="text-lg font-bold md:col-span-3">{t.new}</h2>
        <div><label className="label" htmlFor="n-name">{d.home.name}</label><input id="n-name" name="name" className="field" required minLength={2} maxLength={60} /></div>
        <div><label className="label" htmlFor="n-email">{d.home.email}</label><input id="n-email" name="email" type="email" className="field" required maxLength={120} /></div>
        <div><label className="label" htmlFor="n-service">{d.home.service}</label><select id="n-service" name="service" className="field">{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div className="md:col-span-1"><label className="label" htmlFor="n-address">{d.home.address}</label><input id="n-address" name="address" className="field" required minLength={5} maxLength={140} /></div>
        <div className="md:col-span-1"><label className="label" htmlFor="n-desc">{d.home.description}</label><input id="n-desc" name="description" className="field" required minLength={10} maxLength={600} /></div>
        <div className="flex items-end"><button className="btn" data-testid="btn-create-job">{t.create}</button></div>
      </form>

      <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="status">{t.status}</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="field"><option value="">{t.all}</option>{STATUSES.map((s) => <option key={s} value={s}>{d.track.steps[s]}</option>)}</select></div>
        <button className="btn btn-ghost">{t.filter}</button>
      </form>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="jobs">
            <caption className="sr-only">{t.title}</caption>
            <thead><tr className="border-b border-line"><th className="py-2">{t.no}</th><th>{t.customer}</th><th>{t.service}</th><th>{t.status}</th><th>{t.technician}</th><th>{t.appointment}</th><th> </th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line" data-testid="job-row" data-job={r.jobNo}>
                  <td className="py-2 font-mono font-semibold">#{r.jobNo}</td><td>{r.customerName}</td><td>{r.serviceType.name}</td>
                  <td>{d.track.steps[r.status]}{isOverdue(r.endsAt, r.status as Status, now) && <span className="ml-1 rounded bg-danger px-1 text-xs text-white">{t.overdue}</span>}</td>
                  <td>{r.technician?.name ?? t.unassigned}</td><td className="font-mono text-xs">{r.startsAt && r.endsAt ? `${clock(r.startsAt)}–${clock(r.endsAt).slice(-5)}` : "–"}</td>
                  <td><Link className="underline" href={`/${lang}/admin/jobs/${r.id}`}>{t.open}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

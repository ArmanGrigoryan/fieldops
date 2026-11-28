import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { schedulerRows } from "@/lib/fieldops";
import { isOverdue } from "@/lib/rules";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const clock = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeStyle: "short", dateStyle: "short", timeZone: "Europe/Brussels" }).format(d);

/** Planned and running appointments grouped by technician, earliest first. */
export default async function Schedule({ params }: PageProps<"/[lang]/admin/schedule">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.schedule;
  const rows = await schedulerRows();
  const now = new Date();
  const byTech = new Map<string, typeof rows>();
  for (const r of rows) byTech.set(r.technician?.name ?? "?", [...(byTech.get(r.technician?.name ?? "?") ?? []), r]);
  return (
    <div>
      <AutoRefresh seconds={12} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <p className="mt-1 text-sm text-muted">{t.note}</p>
      {rows.length === 0 ? <p className="mt-4 text-muted">{t.empty}</p> : (
        <div className="mt-4 grid gap-4 md:grid-cols-2" data-testid="schedule">
          {[...byTech.entries()].map(([name, list]) => (
            <section key={name} className="card" aria-label={name} data-testid="tech-column" data-tech={name}>
              <h2 className="text-lg font-bold">{name}</h2>
              <ul className="mt-2 grid gap-2 text-sm">
                {list.map((r) => (
                  <li key={r.id} data-testid="slot" data-job={r.jobNo}>
                    <span className="font-mono">{clock(r.startsAt!)}–{clock(r.endsAt!).slice(-5)}</span> ·{" "}
                    <Link className="underline" href={`/${lang}/admin/jobs/${r.id}`}>#{r.jobNo}</Link> · {r.serviceType.name} · {d.track.steps[r.status]}
                    {isOverdue(r.endsAt, r.status, now) && <span className="ml-1 rounded bg-danger px-1 text-xs text-white">{d.admin.jobs.overdue}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

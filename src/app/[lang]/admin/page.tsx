import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { stats } from "@/lib/fieldops";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;
  const s = await stats();
  const cards: [string, string, string][] = [
    [t.open, String(s.open), "stat-open"],
    [t.unscheduled, String(s.unscheduled), "stat-unscheduled"],
    [t.today, String(s.today), "stat-today"],
    [t.overdue, String(s.overdue), "stat-overdue"],
    [t.completed, String(s.completed), "stat-completed"],
    [t.rate, `${s.rate}%`, "stat-rate"],
  ];
  return (
    <div>
      <AutoRefresh seconds={10} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-3" role="alert">{d.admin.forbidden}</p>}
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value, id]) => (
          <div key={id} className="card"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 text-3xl font-bold" data-testid={id}>{value}</dd></div>
        ))}
      </dl>
      <h2 className="mt-8 text-xl font-bold">{t.workload}</h2>
      <div className="card mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="workload">
          <caption className="sr-only">{t.workload}</caption>
          <thead><tr className="border-b border-line"><th className="py-2">{t.technician}</th><th>{t.holding}</th><th>{t.todayJobs}</th></tr></thead>
          <tbody>
            {s.workload.map((w) => (
              <tr key={w.tech.id} className="border-b border-line" data-testid={`workload-${w.tech.name}`}>
                <th scope="row" className="py-2 font-normal">{w.tech.name} <span className="text-muted">· {w.tech.skills}</span></th>
                <td data-testid="holding">{w.holding}</td><td>{w.today}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

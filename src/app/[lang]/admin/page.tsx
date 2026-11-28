import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { stats } from "@/lib/delivery";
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
    [t.active, String(s.active), "stat-active"],
    [t.pending, String(s.pending), "stat-pending"],
    [t.late, String(s.late), "stat-late"],
    [t.rate, `${s.rate}%`, "stat-rate"],
    [t.delivered, String(s.delivered), "stat-delivered"],
    [t.failed, String(s.failed), "stat-failed"],
  ];
  return (
    <div>
      <AutoRefresh seconds={8} />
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
          <thead><tr className="border-b border-line"><th className="py-2">{t.driver}</th><th>{t.holding}</th><th>{t.capacity}</th><th className="w-1/3"> </th></tr></thead>
          <tbody>
            {s.workload.map((w) => (
              <tr key={w.driver.id} className="border-b border-line" data-testid={`workload-${w.driver.name}`}>
                <th scope="row" className="py-2 font-normal">{w.driver.name} <span className="text-muted">· {w.driver.vehicle}</span></th>
                <td data-testid="holding">{w.holding}</td><td>{w.driver.capacity}</td>
                <td><div className="h-3 rounded bg-white" role="img" aria-label={`${w.holding}/${w.driver.capacity}`}><div className={`h-3 rounded ${w.holding >= w.driver.capacity ? "bg-danger" : "bg-brass"}`} style={{ width: `${Math.min(100, Math.round((w.holding / w.driver.capacity) * 100))}%` }} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createTechnicianAction, updateTechnicianAction } from "../actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Technicians({ params, searchParams }: PageProps<"/[lang]/admin/technicians">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.technicians;
  const rows = await db.technician.findMany({ include: { user: { select: { email: true } } }, orderBy: { name: "asc" } });
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <p className="mt-1 text-sm text-muted">{t.note}</p>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.detail.done} />
      <ul className="mt-4 grid gap-3" data-testid="technicians">
        {rows.map((r) => (
          <li key={r.id} className="card" data-testid="tech-row" data-name={r.name}>
            <form action={updateTechnicianAction.bind(null, lang, r.id)} className="flex flex-wrap items-end gap-3" aria-label={r.name}>
              <div className="min-w-40"><p className="font-semibold">{r.name}</p><p className="text-sm text-muted">{t.login}: {r.user?.email ?? t.none}</p></div>
              <div><label className="label" htmlFor={`sk-${r.id}`}>{t.skills}</label><input id={`sk-${r.id}`} name="skills" defaultValue={r.skills} className="field w-56" maxLength={80} /></div>
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={r.active} /> {t.active}</label>
              <button className="btn btn-ghost">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={createTechnicianAction.bind(null, lang)} className="card mt-6 grid gap-3 md:grid-cols-3" aria-label={t.add}>
        <h2 className="text-lg font-bold md:col-span-3">{t.add}</h2>
        <div><label className="label" htmlFor="t-name">{t.name}</label><input id="t-name" name="name" className="field" required minLength={2} maxLength={40} /></div>
        <div><label className="label" htmlFor="t-skills">{t.skills}</label><input id="t-skills" name="skills" className="field" maxLength={80} /></div>
        <div className="flex items-end"><button className="btn" data-testid="btn-create-tech">{t.create}</button></div>
      </form>
    </div>
  );
}

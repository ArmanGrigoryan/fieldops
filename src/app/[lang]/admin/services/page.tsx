import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createServiceAction, updateServiceAction } from "../actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Services({ params, searchParams }: PageProps<"/[lang]/admin/services">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.services;
  const rows = await db.serviceType.findMany({ orderBy: { name: "asc" } });
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <p className="mt-1 text-sm text-muted">{t.note}</p>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.detail.done} />
      <ul className="mt-4 grid gap-3" data-testid="services">
        {rows.map((r) => (
          <li key={r.id} className="card" data-testid="service-row" data-name={r.name}>
            <form action={updateServiceAction.bind(null, lang, r.id)} className="grid gap-3 md:grid-cols-[1fr_8rem_2fr_auto]" aria-label={r.name}>
              <p className="font-semibold">{r.name}</p>
              <div><label className="label" htmlFor={`du-${r.id}`}>{t.duration}</label><input id={`du-${r.id}`} name="duration" type="number" min={15} max={480} step={5} defaultValue={r.durationMin} className="field" required /></div>
              <div><label className="label" htmlFor={`ck-${r.id}`}>{t.checklist}</label><textarea id={`ck-${r.id}`} name="checklist" rows={4} defaultValue={r.checklist.join("\n")} className="field" required /><p className="mt-1 text-xs text-muted">{t.checklistHelp}</p></div>
              <div className="grid content-start gap-2"><label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={r.active} /> {t.active}</label><button className="btn btn-ghost">{t.save}</button></div>
            </form>
          </li>
        ))}
      </ul>
      <form action={createServiceAction.bind(null, lang)} className="card mt-6 grid gap-3 md:grid-cols-2" aria-label={t.add}>
        <h2 className="text-lg font-bold md:col-span-2">{t.add}</h2>
        <div><label className="label" htmlFor="s-name">{t.name}</label><input id="s-name" name="name" className="field" required minLength={2} maxLength={40} /></div>
        <div><label className="label" htmlFor="s-dur">{t.duration}</label><input id="s-dur" name="duration" type="number" min={15} max={480} step={5} defaultValue={60} className="field" required /></div>
        <div className="md:col-span-2"><label className="label" htmlFor="s-chk">{t.checklist}</label><textarea id="s-chk" name="checklist" rows={4} className="field" required /><p className="mt-1 text-xs text-muted">{t.checklistHelp}</p></div>
        <div className="flex items-end"><button className="btn" data-testid="btn-create-service">{t.create}</button></div>
      </form>
    </div>
  );
}

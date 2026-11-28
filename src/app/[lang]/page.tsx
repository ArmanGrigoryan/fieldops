import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { RequestForm } from "./RequestForm";
import { db } from "@/lib/db";
import { alternates } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.homeTitle, description: d.meta.homeDesc, alternates: alternates(lang) };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const services = await db.serviceType.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const ld = { "@context": "https://schema.org", "@type": "Service", name: "FieldOps Demo field service visits", description: d.meta.homeDesc, serviceType: "Field service visit" };
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <h1 className="text-4xl font-bold">{d.home.title}</h1>
      <p className="mt-2 mb-6 text-lg text-muted">{d.home.lead}</p>
      <RequestForm lang={lang} d={d.home as never} services={services.map((s) => ({ id: s.id, label: `${s.name} · ${d.home.minutes.replace("{min}", String(s.durationMin))}` }))} />
    </div>
  );
}

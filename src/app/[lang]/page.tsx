import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { RequestForm } from "./RequestForm";
import { db } from "@/lib/db";
import { alternates, formatPrice } from "@/lib/site";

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
  const zones = await db.zone.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const ld = { "@context": "https://schema.org", "@type": "Service", name: "DeliveryDesk Demo courier delivery", description: d.meta.homeDesc, serviceType: "Courier delivery" };
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <h1 className="text-4xl font-bold">{d.home.title}</h1>
      <p className="mt-2 mb-6 text-lg text-muted">{d.home.lead}</p>
      <RequestForm lang={lang} d={d.home as never} zones={zones.map((z) => ({ id: z.id, label: `${z.name} · ${formatPrice(z.feeCents, lang)}` }))} />
    </div>
  );
}

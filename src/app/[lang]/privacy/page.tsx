import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "../dictionaries";
import { alternates } from "@/lib/site";

const text = {
  en: { t: "Privacy notice (placeholder)", p: ["This is a demo website. Replace this text with your real privacy notice before going live.", "A service request stores the customer's name and email, the site address, a description of the problem and the history of each step. Technicians are never tracked: they press the on-my-way and arrived buttons by hand and no location is stored. Photos taken during a visit are optional, stay private to staff and are not shown to the customer. Demo data is wiped when the demo is reset.", "No payment details are collected."] },
  nl: { t: "Privacyverklaring (plaatshouder)", p: ["Dit is een demowebsite. Vervang deze tekst door je echte privacyverklaring voordat je live gaat.", "Een aanvraag bewaart de naam en het e-mailadres van de klant, het adres van de plaats, een beschrijving van het probleem en de geschiedenis van elke stap. Technici worden nooit gevolgd: ze drukken zelf op de knoppen onderweg en aangekomen en er wordt geen locatie bewaard. Foto's tijdens een bezoek zijn optioneel, blijven privé voor het personeel en worden niet aan de klant getoond. Demogegevens worden gewist wanneer de demo wordt gereset.", "Er worden geen betaalgegevens verzameld."] },
  fr: { t: "Notice de confidentialité (espace réservé)", p: ["Ceci est un site de démonstration. Remplacez ce texte par votre véritable notice de confidentialité avant la mise en ligne.", "Une demande conserve le nom et l'e-mail du client, l'adresse du lieu, une description du problème et l'historique de chaque étape. Les techniciens ne sont jamais suivis : ils appuient eux-mêmes sur les boutons en route et arrivé et aucune position n'est enregistrée. Les photos prises pendant une visite sont facultatives, restent privées pour l'équipe et ne sont pas montrées au client. Les données de démo sont effacées lors de la réinitialisation.", "Aucune donnée de paiement n'est collectée."] },
};

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: text[lang].t, alternates: alternates(lang, "/privacy"), robots: { index: false, follow: true } };
}

export default async function Privacy({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const c = text[lang];
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-4xl font-bold">{c.t}</h1>
      {c.p.map((p) => (
        <p key={p} className="mt-4">{p}</p>
      ))}
    </div>
  );
}

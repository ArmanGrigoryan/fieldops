import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "../dictionaries";
import { alternates } from "@/lib/site";

const text = {
  en: { t: "Privacy notice (placeholder)", p: ["This is a demo website. Replace this text with your real privacy notice before going live.", "A delivery request stores the customer's name and email, the two addresses and the history of each step. Map positions are simulated: drivers are never tracked in the background. Demo data is wiped when the demo is reset.", "No payment details are collected."] },
  nl: { t: "Privacyverklaring (plaatshouder)", p: ["Dit is een demowebsite. Vervang deze tekst door je echte privacyverklaring voordat je live gaat.", "Een leveringsaanvraag bewaart de naam en het e-mailadres van de klant, de twee adressen en de geschiedenis van elke stap. Kaartposities zijn gesimuleerd: chauffeurs worden nooit op de achtergrond gevolgd. Demogegevens worden gewist wanneer de demo wordt gereset.", "Er worden geen betaalgegevens verzameld."] },
  fr: { t: "Notice de confidentialité (espace réservé)", p: ["Ceci est un site de démonstration. Remplacez ce texte par votre véritable notice de confidentialité avant la mise en ligne.", "Une demande de livraison conserve le nom et l'e-mail du client, les deux adresses et l'historique de chaque étape. Les positions sur la carte sont simulées : les chauffeurs ne sont jamais suivis en arrière-plan. Les données de démo sont effacées lors de la réinitialisation.", "Aucune donnée de paiement n'est collectée."] },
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

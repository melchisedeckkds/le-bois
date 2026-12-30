import { Link, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/identite")({
  component: IdentityPage,
  head: () => ({ meta: [{ title: "Ton identité t’appartient — LE BOIS" }] }),
});

const ROWS = [
  ["Public", "Ton pseudo Chill, ton profil et ce que tu publies.", "Tant que le compte existe."],
  ["Privé, pour te connecter", "Ton identifiant de connexion et un identifiant technique interne.", "Tant que le compte existe."],
  ["Sécurité", "Empreinte de ton mot de passe, de ta clé et de tes codes (jamais en clair), sessions (date, type de navigateur, adresse IP chez notre hébergeur), alertes.", "Alertes : 180 jours. Compteurs anti-abus, sans identifiant ni adresse lisibles : 2 jours."],
  ["Facultatif", "Une adresse de secours, seulement si tu l’ajoutes.", "Jusqu’à ce que tu la retires."],
  ["Fonctionnement", "Année de naissance, réglages, notifications, signalements.", "Selon la nécessité du service."],
];

function IdentityPage() {
  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-4 bg-background px-5 py-10 text-foreground">
      <h1 className="font-heading text-2xl font-bold">Ton identité t’appartient</h1>
      <p className="text-sm leading-relaxed">
        Pour rejoindre Le Bois, tu n’as pas besoin de donner ton adresse e-mail ou ton numéro de téléphone. Tu choisis ton
        pseudo, tu protèges ton compte et tu décides des moyens de récupération que tu souhaites ajouter. Tes identifiants
        techniques restent privés. Ton identité Chill et tes activités Mesquin restent régies par les règles de
        confidentialité du Bois.
      </p>
      {ROWS.map(([title, what, how]) => (
        <section key={title} className="rounded-2xl border border-border bg-card/50 p-4">
          <h2 className="font-heading text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{what}</p>
          <p className="mt-1 text-xs text-muted-foreground">Conservation : {how}</p>
        </section>
      ))}
      <p className="text-xs leading-relaxed text-muted-foreground">
        L’anonymat n’est jamais absolu : les hébergeurs voient des données techniques, ta façon d’écrire peut te trahir,
        et la loi peut imposer des communications. La vérification anti-robot est fournie par Cloudflare. La connexion
        avec Google, si tu la choisis, transmet ton adresse Google.
      </p>
      <Link to="/" className="text-sm text-primary underline">Retour à l’accueil</Link>
    </main>
  );
}

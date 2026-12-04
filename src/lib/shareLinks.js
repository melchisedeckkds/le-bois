// Messages de partage vers les autres réseaux : un ton différent selon le format, pour donner envie de cliquer.
// Aucun texte privé n'y figure (confessions, ragots) : seul le lien porte l'aperçu, filtré côté serveur.

const TEMPLATES = {
  discussion: "💬 Ça débat sur LE BOIS… et ton avis manque. Viens voir 👇",
  question: "❓ Une question posée sur LE BOIS, j’ai besoin de ton avis 👇",
  poll: "📊 Je viens de voter sur LE BOIS. Et toi, tu choisis quoi ? 👇",
  media: "📸 Regarde ce qui circule sur LE BOIS 👇",
  express: "⚡ Bois Express : ça bouge sur LE BOIS 👇",
  confession: "🤫 Une confession anonyme circule sur LE BOIS… Tu ne vas pas en revenir 👇",
  ragot: "👀 Un ragot (non vérifié) circule sur LE BOIS. Viens te faire ta propre idée 👇",
  tribunal: "⚖️ Tribunal LE BOIS : deux camps, un vote. Tu es de quel côté ? 👇",
  group: "👥 Rejoins ce coin sur LE BOIS, ça se passe entre étudiants 👇",
  app: "🔥 Viens, on fend le bois ! Le réseau social des étudiants camerounais 👇",
};

export function shareText(kind) {
  return TEMPLATES[kind] || TEMPLATES.discussion;
}

export const linkFor = (token) => `${window.location.origin}/s/${token}`;

export function networkUrls(url, text) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  const both = encodeURIComponent(`${text}\n${url}`);
  return {
    whatsapp: `https://wa.me/?text=${both}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}&quote=${t}`,
    x: `https://twitter.com/intent/tweet?text=${t}&url=${u}`,
    telegram: `https://t.me/share/url?url=${u}&text=${t}`,
    sms: `sms:?&body=${both}`,
  };
}

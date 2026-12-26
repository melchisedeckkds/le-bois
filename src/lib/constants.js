export const UNIVERSITES = [
  "ENSPY",
  "Université de Yaoundé I",
  "Université de Yaoundé II",
  "Université de Douala",
  "ESSEC",
  "Polytechnique de Douala",
  "ISTA",
  "Université de Dschang",
  "Université de Buea",
  "Autre établissement",
];

export const VILLES = [
  "Yaoundé",
  "Douala",
  "Bafoussam",
  "Garoua",
  "Buea",
  "Bamenda",
  "Kribi",
  "Ngaoundéré",
  "Autre ville",
];

export const COMMUNITIES = ["Général", ...UNIVERSITES, ...VILLES];

export const FORMATS = [
  { id: "discussion", label: "Discussion", hint: "Lance un sujet" },
  { id: "question", label: "Question", hint: "Demande au bois" },
  { id: "confession", label: "Confession", hint: "Dis ce que tu gardes" },
  { id: "ragot", label: "Ragot", hint: "Information non vérifiée" },
  { id: "poll", label: "Sondage", hint: "2 à 6 options" },
  { id: "media", label: "Média", hint: "Jusqu’à 4 images" },
  { id: "express", label: "Bois Express", hint: "280 caractères" },
];

export const KIND_LABELS = {
  discussion: "Discussion",
  confession: "Confession",
  ragot: "Ragot",
  poll: "Sondage",
  question: "Question",
  media: "Média",
  express: "Bois Express",
  share: "Partage",
  boite: "Boîte à bois",
};

export const KIND_STYLES = {
  discussion: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  confession: "border-violet-400/30 bg-violet-400/10 text-violet-300",
  ragot: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  poll: "border-pink-400/30 bg-pink-400/10 text-pink-300",
  question: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  media: "border-border bg-secondary text-muted-foreground",
  express: "border-copper/40 bg-copper/10 text-copper",
  share: "border-border bg-secondary text-muted-foreground",
  boite: "border-copper/40 bg-copper/10 text-copper",
};

export const REACTIONS = [
  { type: "like", label: "J’aime" },
  { type: "approve", label: "J’approuve" },
  { type: "laugh", label: "Ça me fait rire" },
  { type: "hot", label: "Ça chauffe" },
  { type: "surprised", label: "Surpris" },
  { type: "think", label: "À réfléchir" },
];

export const REPORT_REASONS = [
  { value: "harcelement", label: "Harcèlement" },
  { value: "doxxing", label: "Données personnelles" },
  { value: "menaces", label: "Menaces" },
  { value: "usurpation", label: "Usurpation d’identité" },
  { value: "contenu_intime", label: "Contenu intime non consenti" },
  { value: "arnaque", label: "Arnaque" },
  { value: "spam", label: "Spam" },
  { value: "illegal", label: "Contenu illégal" },
  { value: "mineur", label: "Mineur en danger" },
  { value: "autre", label: "Autre" },
];

export const DICTIONARY = [
  { term: "Fend le bois", meaning: "Travaille dur, avance malgré tout.", example: "Depuis les partiels, il fend le bois." },
  { term: "Kongossa", meaning: "Les rumeurs et discussions de quartier.", example: "Le kongossa du campus, c’est nous." },
  { term: "Tchop", meaning: "Manger.", example: "On tchop avant le cours de 10h." },
  { term: "Dja", meaning: "Aller, partir.", example: "Je dja au campus." },
  { term: "Wanda", meaning: "Sortir, faire la fête.", example: "On wanda samedi après les cours." },
  { term: "Sapologie", meaning: "L’art de bien s’habiller.", example: "Sa sapologie impressionne la promo." },
  { term: "Mbom", meaning: "Type, mec.", example: "Le mbom de la salle 4 a les notes." },
  { term: "Nyanga", meaning: "Élégance, allure.", example: "Il est venu avec la nyanga." },
  { term: "Tchouk", meaning: "Tout de suite, directement.", example: "Réponds tchouk, pas demain." },
  { term: "Yamo", meaning: "Vite.", example: "Yamo, le taxi part." },
  { term: "Massa", meaning: "Beaucoup, très.", example: "Il y a massa de monde à la bibli." },
  { term: "Brouteur", meaning: "Arnaqueur en ligne.", example: "Ne clique pas, c’est un brouteur." },
];

// Génère les cartes d'aperçu 1200×630 (public/og/*.png) utilisées par les liens partagés.
// Usage : NODE_PATH=$(npm root -g) node branding/make-og.mjs   (nécessite Playwright)
import { createRequire } from "module";
import fs from "node:fs";
const { chromium } = createRequire(process.env.NODE_PATH + "/")("playwright");

const ICON = {
  discussion: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  question: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  poll: '<line x1="12" x2="12" y1="20" y2="10"/><line x1="18" x2="18" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="16"/>',
  photo: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  confession: '<path d="M2 8c0 0 4-3 10-3s10 3 10 3c0 6-4 10-10 10S2 14 2 8z"/><path d="M6.5 10.5c1-.9 2.6-.9 3.6.2M13.9 10.7c1-1.1 2.6-1.1 3.6-.2"/>',
  ragot: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  tribunal: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  boite: '<path d="M22 17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.5C2 7 4 5 6.5 5H18c2.2 0 4 1.8 4 4v8Z"/><polyline points="15,9 18,9 18,11"/><path d="M6.5 5C9 5 11 7 11 9.5V17a2 2 0 0 1-2 2"/><line x1="6" x2="7" y1="10" y2="10"/>',
  group: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
};
const CARDS = {
  boite: ["BOÎTE À BOIS", "Écris ce que tu n'oses pas dire.\nSous masque.", null],
  app: ["VIENS, ON FEND LE BOIS", "Le réseau des étudiants camerounais.\nChill sous ton nom, Mesquin sous masque.", null],
  discussion: ["DISCUSSION", "Une conversation s'anime.\nDonne ton avis.", null],
  question: ["QUESTION", "Quelqu'un cherche une réponse.\nC'est peut-être toi.", null],
  poll: ["SONDAGE", "Vote en un geste.\nVois ce que pensent les autres.", null],
  photo: ["PHOTO", "Une image circule.\nViens la voir.", null],
  confession: ["CONFESSION", "Anonyme. Discret.\nSans te montrer.", null],
  ragot: ["RAGOT", "À toi de juger.\nRépondre est un droit.", "NON VÉRIFIÉ"],
  tribunal: ["TRIBUNAL", "Deux camps. Des arguments.\nUn verdict.", null],
  group: ["COIN", "Rejoins la discussion\nde ta fac, de ton quartier.", null],
};
const logo = `data:image/svg+xml;base64,${fs.readFileSync("branding/icon.svg").toString("base64")}`;
const html = (key, [label, sub, pill]) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#14110F;font-family:Inter,sans-serif;color:#F5F1EC;position:relative;overflow:hidden}
.glow{position:absolute;inset:0;background:radial-gradient(900px 520px at 12% 105%,rgba(232,121,58,.42),transparent 62%),radial-gradient(600px 400px at 100% 0,rgba(232,121,58,.12),transparent 60%)}
.badge{position:absolute;left:84px;top:118px;width:330px;height:330px;border-radius:84px;background:#1d1713;border:3px solid rgba(232,121,58,.55);display:grid;place-items:center}
.badge svg{width:190px;height:190px;stroke:#E8793A;stroke-width:1.6;fill:none;stroke-linecap:round;stroke-linejoin:round}
.badge img{width:250px;height:250px}
.txt{position:absolute;left:470px;right:70px;top:128px}
.label{font-weight:900;font-size:${label.length > 12 ? 70 : 104}px;line-height:1.02;letter-spacing:-1.5px;color:#fff}
.sub{margin-top:30px;font-size:38px;line-height:1.3;color:#C9BFB4;white-space:pre-line;font-weight:500}
.pill{display:inline-block;margin-top:34px;padding:10px 24px;border-radius:99px;border:3px solid #E8B03A;color:#E8B03A;font-weight:800;font-size:28px;letter-spacing:2px}
.brand{position:absolute;left:84px;bottom:52px;font-weight:900;font-size:44px;letter-spacing:6px}.brand b{color:#E8793A}
.slogan{position:absolute;right:70px;bottom:58px;font-size:30px;color:#E8793A;font-weight:600}
</style><div class="glow"></div>
<div class="badge">${key === "app" ? `<img src="${logo}">` : `<svg viewBox="0 0 24 24">${ICON[key]}</svg>`}</div>
<div class="txt"><div class="label">${label}</div><div class="sub">${sub}</div>${pill ? `<div class="pill">${pill}</div>` : ""}</div>
<div class="brand">LE BOIS<b>.</b></div><div class="slogan">Viens, on fend le bois.</div>`;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
for (const [key, spec] of Object.entries(CARDS)) {
  await p.setContent(html(key, spec));
  await p.waitForTimeout(150);
  await p.screenshot({ path: `public/og/${key}.png` });
}
await b.close();
console.log("cartes :", Object.keys(CARDS).join(", "));

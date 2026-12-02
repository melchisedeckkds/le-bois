// Génère toutes les icônes de l'application à partir d'UNE image carrée (PNG/JPG/SVG, idéalement 1024×1024).
// Usage :  npm run icons -- chemin/vers/icone.png
// Produit dans public/ : favicon.svg (si SVG) · icon-192/512.png · apple-touch-icon.png · icon-maskable-512.png
import sharp from "sharp";
import fs from "node:fs";

const src = process.argv[2];
if (!src || !fs.existsSync(src)) {
  console.error("Usage : npm run icons -- chemin/vers/icone.png");
  process.exit(1);
}
const BG = "#14110F";
const img = () => sharp(src, { density: 300 }).flatten({ background: BG });
const out = (name) => `public/${name}`;

await img().resize(192, 192).png().toFile(out("icon-192.png"));
await img().resize(512, 512).png().toFile(out("icon-512.png"));
await img().resize(180, 180).png().toFile(out("apple-touch-icon.png"));
// Version « maskable » : le dessin occupe 70 % du carré, le reste est du fond uni (zone de sécurité Android).
const inner = await img().resize(358, 358).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 3, background: BG } })
  .composite([{ input: inner, gravity: "centre" }])
  .png()
  .toFile(out("icon-maskable-512.png"));
if (src.toLowerCase().endsWith(".svg")) fs.copyFileSync(src, out("favicon.svg"));
else {
  // favicon : version PNG encapsulée dans un SVG pour rester compatible avec <link rel="icon" type="image/svg+xml">
  const b64 = (await img().resize(256, 256).png().toBuffer()).toString("base64");
  fs.writeFileSync(out("favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><image width="256" height="256" href="data:image/png;base64,${b64}"/></svg>`);
}
console.log("Icônes générées dans public/. Relance `npm run build`.");

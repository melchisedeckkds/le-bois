import qrcode from "qrcode-generator";

export const CARD_FORMATS = [
  { id: "story", label: "Story 9:16", width: 1080, height: 1920 },
  { id: "square", label: "Carré", width: 1080, height: 1080 },
  { id: "link", label: "Aperçu de lien", width: 1200, height: 630 },
];
export const CARD_TEMPLATES = {
  invitation: { label: "Invitation", title: "Écris-moi sous masque" },
  confession: { label: "Confession", title: "Confession" },
  question: { label: "Question", title: "La question" },
  reponse: { label: "Réponse du concerné", title: "Le concerné a répondu" },
  discussion: { label: "Discussion", title: "Le bois en discute" },
};

const DARK = "#14110F";
const EMBER = "#E8793A";
const BROWN = "#241D18";
const PAPER = "#F6EFE8";
const MUTED = "#A99A8C";
const HEAD = "Sora, system-ui, sans-serif";
const BODY = "Inter, system-ui, sans-serif";

function loadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of String(text || "").split(/\n+/)) {
    let line = "";
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (ctx.measureText(word).width > width) {
        let cut = word.length - 1;
        while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > width) cut -= 1;
        if (line) { lines.push(line); line = ""; }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > width) { lines.push(line); line = word; }
      else line = next;
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Réduit la taille jusqu'à tenir dans le bloc, puis coupe avec « … »
function fit(ctx, text, width, height, { max, min, weight, family }) {
  let size = max;
  let lines;
  for (;;) {
    ctx.font = `${weight} ${size}px ${family}`;
    lines = wrap(ctx, text, width);
    if (lines.length * size * 1.35 <= height || size <= min) break;
    size -= 2;
  }
  const room = Math.max(1, Math.floor(height / (size * 1.35)));
  if (lines.length > room) {
    lines = lines.slice(0, room);
    let last = lines[room - 1];
    while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines[room - 1] = `${last}…`;
  }
  return { size, lines, height: lines.length * size * 1.35 };
}

function draw(ctx, block, x, y, color, weight, family) {
  ctx.font = `${weight} ${block.size}px ${family}`;
  ctx.fillStyle = color;
  block.lines.forEach((line, i) => ctx.fillText(line, x, y + block.size + i * block.size * 1.35));
  return y + block.height;
}

function drawQr(ctx, url, x, y, size) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const cell = Math.floor(size / (count + 4));
  const side = cell * (count + 4);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(x, y, side, side);
  ctx.fillStyle = DARK;
  for (let r = 0; r < count; r += 1) {
    for (let c = 0; c < count; c += 1) {
      if (qr.isDark(r, c)) ctx.fillRect(x + (c + 2) * cell, y + (r + 2) * cell, cell, cell);
    }
  }
  return side;
}

/**
 * Dessine une carte. N'accepte que du contenu public : catégorie, texte publié, réponse, compteurs, lien.
 * `url` vide = partage de lien interdit : ni lien ni QR code.
 */
export async function renderCard({ format, template, category, title, message, reply, stats, url }) {
  const { width: W, height: H } = CARD_FORMATS.find((f) => f.id === format) || CARD_FORMATS[0];
  if (document.fonts?.load) {
    await Promise.all(["700 40px Sora", "600 40px Sora", "400 40px Inter", "500 40px Inter"].map((f) => document.fonts.load(f))).catch(() => {});
  }
  const logo = await loadImage("/icon-512.png");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const wide = W > H;
  const pad = wide ? 56 : 80;

  ctx.fillStyle = DARK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 1.15, 0, W / 2, H * 1.15, H * 0.8);
  glow.addColorStop(0, "rgba(232,121,58,0.32)");
  glow.addColorStop(1, "rgba(232,121,58,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // En-tête : logo et signature
  const mark = wide ? 68 : 88;
  if (logo) ctx.drawImage(logo, pad, pad, mark, mark);
  ctx.fillStyle = PAPER;
  ctx.font = `700 ${wide ? 30 : 38}px ${HEAD}`;
  ctx.fillText("LE BOIS", pad + mark + 24, pad + mark * 0.48);
  ctx.fillStyle = MUTED;
  ctx.font = `400 ${wide ? 20 : 26}px ${BODY}`;
  ctx.fillText("Viens, on fend le bois.", pad + mark + 24, pad + mark * 0.9);

  const qrSize = url ? (wide ? 230 : format === "story" ? 300 : 210) : 0;
  const footer = url ? qrSize + pad : pad + 40;
  const contentW = wide && url ? W - pad * 3 - qrSize : W - pad * 2;
  const top = pad + mark + (wide ? 36 : format === "story" ? 120 : 48);
  const bottom = wide ? H - pad : H - footer - (format === "story" ? 90 : 36);

  ctx.fillStyle = EMBER;
  ctx.font = `600 ${wide ? 22 : 30}px ${HEAD}`;
  ctx.fillText(String(category || "").toUpperCase(), pad, top);
  ctx.fillStyle = PAPER;
  const heading = fit(ctx, title || CARD_TEMPLATES[template]?.title, contentW, wide ? 80 : 190, {
    max: wide ? 40 : 58, min: 26, weight: 700, family: HEAD,
  });
  let y = draw(ctx, heading, pad, top + 14, PAPER, 700, HEAD) + (wide ? 20 : 36);

  const inner = wide ? 28 : 44;
  const replyRoom = reply ? Math.floor((bottom - y) * 0.42) : 0;
  const statsRoom = stats ? (wide ? 44 : 60) : 0;
  const panel = (text, room, fill, color, label, max) => {
    const labelH = label ? (wide ? 34 : 46) : 0;
    const block = fit(ctx, text, contentW - inner * 2, room - inner * 2 - labelH, {
      max, min: wide ? 20 : 30, weight: 500, family: BODY,
    });
    const h = block.height + inner * 2 + labelH;
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(pad, y, contentW, h, 28);
    else ctx.rect(pad, y, contentW, h);
    ctx.fill();
    if (label) {
      ctx.fillStyle = EMBER;
      ctx.font = `700 ${wide ? 18 : 26}px ${HEAD}`;
      ctx.fillText(label, pad + inner, y + inner + (wide ? 14 : 20));
    }
    draw(ctx, block, pad + inner, y + inner - 6 + labelH, color, 500, BODY);
    y += h + (wide ? 16 : 28);
  };
  if (message) panel(message, bottom - y - replyRoom - statsRoom, BROWN, PAPER, "", wide ? 36 : 54);
  if (reply) panel(reply, bottom - y - statsRoom, "#33241B", PAPER, "LE CONCERNÉ", wide ? 30 : 44);
  if (stats) {
    ctx.fillStyle = MUTED;
    ctx.font = `500 ${wide ? 22 : 32}px ${BODY}`;
    ctx.fillText(stats, pad, y + (wide ? 24 : 36));
  }

  if (url) {
    const x = wide ? W - pad - qrSize : pad;
    const qy = H - pad - qrSize;
    const side = drawQr(ctx, url, x, qy, qrSize);
    const short = url.replace(/^https?:\/\//, "").split("#")[0];
    ctx.fillStyle = PAPER;
    if (wide) {
      const block = fit(ctx, "Scanne pour participer", side, 40, { max: 22, min: 16, weight: 600, family: HEAD });
      draw(ctx, block, x, qy - 46, PAPER, 600, HEAD);
    } else {
      const tx = x + side + 36;
      const tw = W - tx - pad;
      ctx.font = `700 ${format === "story" ? 40 : 34}px ${HEAD}`;
      ctx.fillText("Scanne pour participer", tx, qy + side / 2 - 10, tw);
      const link = fit(ctx, short, tw, 80, { max: 26, min: 18, weight: 400, family: BODY });
      draw(ctx, link, tx, qy + side / 2 + 6, MUTED, 400, BODY);
    }
  }
  return canvas;
}

export const canvasToBlob = (canvas) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export impossible."))), "image/png"));

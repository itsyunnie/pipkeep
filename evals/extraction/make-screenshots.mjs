// Draws the mock chat screenshots described in a dataset (dev-set.json unless another file is named).
// Run from the repository root: node evals/extraction/make-screenshots.mjs [dataset.json]
// Images are written next to the dataset. Real screenshots, which have no `chat`, are left alone.
// The PNGs are committed, so the evaluation does not depend on the fonts of the machine that runs it.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";

const dataset = process.argv[2] ?? "evals/extraction/dev-set.json";
const dir = dirname(dataset);
const font = "PingFang SC, Heiti SC, Arial Unicode MS, Arial, sans-serif";
const width = 900;
const escape = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function draw(chat) {
  const top = chat.statusBar ? 44 : 0;
  let y = top + 96 + 34;
  let body = "";
  for (const message of chat.messages) {
    if (message.time) {
      body += `<text x="${width / 2}" y="${y + 10}" text-anchor="middle" font-family="${font}" font-size="22" fill="#8e8e93">${escape(message.time)}</text>`;
      y += 46;
      continue;
    }
    const mine = message.from === "me";
    const x = mine ? 240 : 40;
    if (chat.group && !mine) {
      body += `<text x="${x + 8}" y="${y + 6}" font-family="${font}" font-size="21" fill="#6e6e73">${escape(message.from)}</text>`;
      y += 22;
    }
    const height = 34 + message.lines.length * 40;
    body += `<rect x="${x}" y="${y}" width="620" height="${height}" rx="22" fill="${mine ? "#95ec69" : "#ffffff"}"/>`;
    message.lines.forEach((line, i) => {
      body += `<text x="${x + 26}" y="${y + 48 + i * 40}" font-family="${font}" font-size="27" fill="#1c1c1e">${escape(line)}</text>`;
    });
    y += height + 26;
  }
  const height = y + 20;
  const status = chat.statusBar
    ? `<rect width="${width}" height="44" fill="#f7f7f7"/><text x="40" y="31" font-family="${font}" font-size="22" font-weight="600" fill="#111">9:41</text><text x="${width - 40}" y="31" text-anchor="end" font-family="${font}" font-size="20" fill="#111">5G  82%</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#ededed"/>${status}<rect y="${top}" width="${width}" height="96" fill="#f7f7f7"/><text x="${width / 2}" y="${top + 60}" text-anchor="middle" font-family="${font}" font-size="30" fill="#111">${escape(chat.title)}</text>${body}</svg>`;
}

const set = JSON.parse(readFileSync(dataset, "utf8"));
for (const source of set.sources.filter(source => source.image && source.chat)) {
  const file = join(dir, source.image);
  mkdirSync(dirname(file), { recursive: true });
  await sharp(Buffer.from(draw(source.chat))).png({ compressionLevel: 9 }).toFile(file);
  console.log("drew", file);
}

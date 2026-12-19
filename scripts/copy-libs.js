// Copie les bibliothèques navigateur dans src/lib/ (pas de bundler nécessaire).
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "src", "lib");
const libs = [
  ["web3/dist/web3.min.js", "web3.min.js"],
  ["qrcode-generator/qrcode.js", "qrcode.js"],
];

fs.mkdirSync(outDir, { recursive: true });
for (const [from, to] of libs) {
  const src = path.join(root, "node_modules", from);
  if (!fs.existsSync(src)) {
    console.error(`Introuvable : ${src}. Lancez "npm install".`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(outDir, to));
  console.log(`${to} copié dans src/lib/`);
}

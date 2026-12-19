// Copie la version navigateur de Web3.js dans src/lib/ (pas de bundler nécessaire).
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const src = path.join(root, "node_modules", "web3", "dist", "web3.min.js");
const outDir = path.join(root, "src", "lib");

if (!fs.existsSync(src)) {
  console.error(`Introuvable : ${src}. Lancez "npm install".`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(src, path.join(outDir, "web3.min.js"));
console.log("web3.min.js copié dans src/lib/");

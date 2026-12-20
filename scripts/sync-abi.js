// Copie les artefacts Truffle (ABI + adresses déployées) vers src/abi/
// pour que le frontend, servi depuis src/, puisse les charger.
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const buildDir = path.join(root, "build", "contracts");
const outDir = path.join(root, "src", "abi");
const contracts = ["ActorManagement", "SupplyChain", "QualityControl"];

fs.mkdirSync(outDir, { recursive: true });

for (const name of contracts) {
  const src = path.join(buildDir, `${name}.json`);
  if (!fs.existsSync(src)) {
    console.error(`Artefact manquant : ${src}. Lancez d'abord "npm run migrate".`);
    process.exit(1);
  }
  const artifact = JSON.parse(fs.readFileSync(src, "utf8"));
  // On ne garde que ce dont le frontend a besoin
  const slim = { contractName: artifact.contractName, abi: artifact.abi, networks: artifact.networks };
  fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(slim, null, 2));
  const nets = Object.entries(artifact.networks || {})
    .map(([id, n]) => `${id} -> ${n.address}`)
    .join(", ");
  console.log(`${name}: ${nets || "aucun déploiement"}`);
}

// Chargement des contrats : ABI + adresse déployée (depuis src/abi/, générés par `npm run sync-abi`).
/* global Web3 */

// Même hôte que la page : fonctionne aussi depuis un téléphone sur le réseau local (npm run chain:lan)
export const READ_ONLY_RPC = `http://${location.hostname || "127.0.0.1"}:7545`;

async function loadArtifact(name) {
  const res = await fetch(`abi/${name}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`abi/${name}.json introuvable. Lancez "npm run migrate".`);
  return res.json();
}

/**
 * @param provider  window.ethereum (écriture) ou URL RPC (lecture seule)
 * @returns {{ web3, actorManagement, supplyChain, qualityControl, networkId }}
 *          qualityControl vaut null si le contrat qualité n'est pas déployé.
 */
export async function loadContracts(provider) {
  const web3 = new Web3(provider);
  const networkId = String(await web3.eth.net.getId());
  const [amArt, scArt, qcArt] = await Promise.all([
    loadArtifact("ActorManagement"),
    loadArtifact("SupplyChain"),
    loadArtifact("QualityControl").catch(() => null),
  ]);

  const amNet = amArt.networks[networkId];
  const scNet = scArt.networks[networkId];
  if (!amNet || !scNet) {
    const known = Object.keys(scArt.networks).join(", ") || "aucun";
    throw new Error(
      `Contrats non déployés sur le réseau ${networkId} (réseaux connus : ${known}). ` +
        `Vérifiez que MetaMask est sur "OliveChain Local" et relancez "npm run migrate".`
    );
  }

  return {
    web3,
    networkId,
    actorManagement: new web3.eth.Contract(amArt.abi, amNet.address),
    supplyChain: new web3.eth.Contract(scArt.abi, scNet.address),
    qualityControl: qcArt?.networks[networkId]
      ? new web3.eth.Contract(qcArt.abi, qcArt.networks[networkId].address)
      : null,
  };
}

/** Lit un acteur et normalise les types (Web3 v4 renvoie des BigInt). */
export async function readActor(actorManagement, address) {
  const a = await actorManagement.methods.getActor(address).call();
  return { address, name: a.name, organization: a.organization, role: Number(a.role), active: a.active };
}

/** Lit un lot, avec sa fiche produit, et normalise les types. */
export async function readBatch(supplyChain, id) {
  const [b, d] = await Promise.all([
    supplyChain.methods.getBatch(id).call(),
    supplyChain.methods.getProductDetails(id).call(),
  ]);
  return {
    id: Number(b.id),
    productName: b.productName,
    batchNumber: b.batchNumber,
    origin: b.origin,
    quantity: Number(b.quantity),
    productionDate: Number(b.productionDate),
    producer: b.producer,
    currentHolder: b.currentHolder,
    status: Number(b.status),
    parentId: Number(b.parentId),
    variety: d.variety,
    delegation: d.delegation,
    monastirIP: Boolean(d.monastirIP),
  };
}

export async function readTransfer(supplyChain, id) {
  const t = await supplyChain.methods.getTransfer(id).call();
  return { sender: t.sender, receiver: t.receiver, status: Number(t.status), timestamp: Number(t.timestamp) };
}

/** Liste tous les acteurs enregistrés. */
export async function listActors(actorManagement) {
  const count = Number(await actorManagement.methods.getActorCount().call());
  const addrs = await Promise.all(
    Array.from({ length: count }, (_, i) => actorManagement.methods.getActorAt(i).call())
  );
  return Promise.all(addrs.map((a) => readActor(actorManagement, a)));
}

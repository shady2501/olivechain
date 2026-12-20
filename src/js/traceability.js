// Page publique : recherche d'un lot et reconstruction de son parcours à partir des événements.
import { ROLES, STATUSES, Status, statusBadge, fmtDate, shortAddr, escapeHtml, errMsg, campaignOf, ipBadge } from "./app.js";
import { hasMetaMask } from "./wallet.js";
import { loadContracts, readBatch, readActor, READ_ONLY_RPC } from "./contract.js";
import { qrSvg, lotUrl, showLabel } from "./qr.js";
import { latestAnalysis, readLimits, qualityBlock, gradeBadge, Grade } from "./quality.js";

const $ = (id) => document.getElementById(id);
const EVENTS = [
  "BatchCreated",
  "BatchTransferred",
  "BatchReceived",
  "BatchRejected",
  "IncidentReported",
  "BatchStatusUpdated",
  "BatchSplit",
];

let contracts;
const actorCache = new Map();

async function actor(addr) {
  if (!actorCache.has(addr)) actorCache.set(addr, await readActor(contracts.actorManagement, addr));
  return actorCache.get(addr);
}

/** « Huilerie du Sahel (producteur) » avec l'adresse en infobulle. */
async function who(addr) {
  const a = await actor(addr);
  const label = escapeHtml(a.organization || a.name || shortAddr(addr));
  return `<span class="who" title="${addr}">${label}</span> <span class="muted">(${ROLES[a.role].toLowerCase()})</span>`;
}

const lotLink = (id) => `<a href="?id=${id}">lot #${id}</a>`;

async function describe(ev) {
  const v = ev.returnValues;
  switch (ev.event) {
    case "BatchCreated":
      return { cls: "tl-created", title: "Lot enregistré à l'huilerie", body: `par ${await who(v.producer)}` };
    case "BatchTransferred":
      return { cls: "tl-transfer", title: "Lot expédié", body: `de ${await who(v.from)} à ${await who(v.to)}` };
    case "BatchReceived":
      return { cls: "tl-received", title: "Réception confirmée", body: `par ${await who(v.to)}` };
    case "BatchRejected":
      return { cls: "tl-rejected", title: "Livraison refusée", body: `par ${await who(v.to)}, motif : « ${escapeHtml(v.reason)} »` };
    case "IncidentReported":
      return { cls: "tl-incident", title: "Incident signalé", body: `« ${escapeHtml(v.description)} », par ${await who(v.reporter)}` };
    case "BatchSplit":
      return {
        cls: "tl-split",
        title: `Division : ${v.quantity} L deviennent le ${lotLink(v.childId)}`,
        body: `${escapeHtml(v.childBatchNumber)}, par ${await who(v.holder)}`,
      };
    case "QualityAnalyzed":
      return {
        cls: "tl-quality",
        title: `Analyse de laboratoire : ${gradeBadge(v.grade)}`,
        body: `rapport ${escapeHtml(v.reportRef)}, par ${await who(v.laboratory)}`,
      };
    case "BatchStatusUpdated": {
      const s = Number(v.status);
      if (s === Status.AVAILABLE_FOR_SALE) return { cls: "tl-sale", title: "Mis en vente", body: "" };
      if (s === Status.SPLIT) return { cls: "tl-status", title: "Lot entièrement réparti", body: "" };
      return { cls: "tl-status", title: `Statut : ${STATUSES[s].toLowerCase()}`, body: "" };
    }
    default:
      return { cls: "tl-status", title: ev.event, body: "" };
  }
}

const byChainOrder = (a, c) => Number(a.blockNumber) - Number(c.blockNumber) || Number(a.logIndex) - Number(c.logIndex);

async function eventsOf(batchId) {
  const range = { filter: { batchId }, fromBlock: 0, toBlock: "latest" };
  const lists = await Promise.all([
    ...EVENTS.map((name) => contracts.supplyChain.getPastEvents(name, range)),
    contracts.qualityControl ? contracts.qualityControl.getPastEvents("QualityAnalyzed", range) : [],
  ]);
  return lists.flat().sort(byChainOrder);
}

/**
 * Parcours complet d'un lot : l'historique de ses lots d'origine (jusqu'au moment
 * de la division qui l'a créé), puis son propre historique.
 */
async function fullJourney(batch) {
  const lineage = [batch];
  while (lineage[lineage.length - 1].parentId) {
    lineage.push(await readBatch(contracts.supplyChain, lineage[lineage.length - 1].parentId));
  }

  const journey = [];
  for (let k = lineage.length - 1; k >= 1; k--) {
    const ancestor = lineage[k];
    const child = lineage[k - 1];
    const evs = await eventsOf(ancestor.id);
    const cut = evs.findIndex((e) => e.event === "BatchSplit" && Number(e.returnValues.childId) === child.id);
    evs
      .slice(0, cut + 1)
      .filter((e) => e.event !== "BatchSplit" || Number(e.returnValues.childId) === child.id)
      .forEach((e) => journey.push({ ev: e, from: ancestor.id }));
  }
  (await eventsOf(batch.id)).forEach((e) => journey.push({ ev: e, from: batch.id }));
  return { journey, lineage };
}

async function search(id) {
  const out = $("result");
  out.innerHTML = `<section class="card"><div class="skeleton"></div><div class="skeleton"></div></section>`;
  try {
    const b = await readBatch(contracts.supplyChain, id);
    const [{ journey, lineage }, childIds] = await Promise.all([
      fullJourney(b),
      contracts.supplyChain.methods.getChildren(id).call(),
    ]);
    const children = childIds.map(Number);
    const qc = contracts.qualityControl;
    const [quality, limits] = qc ? await Promise.all([latestAnalysis(qc, lineage), readLimits(qc, Grade.EXTRA_VIRGIN)]) : [null, null];
    b.grade = quality ? quality.analysis.grade : Grade.UNCLASSIFIED;

    const showStatus = $("show-status").checked;
    const items = [];
    for (const { ev, from } of journey) {
      const s = ev.event === "BatchStatusUpdated" ? Number(ev.returnValues.status) : null;
      if (s !== null && s !== Status.AVAILABLE_FOR_SALE && !showStatus) continue;
      const d = await describe(ev);
      const inherited = from !== b.id;
      items.push(`<li class="${d.cls}${inherited ? " tl-inherited" : ""}">
        <span class="tl-node"><span class="leaf" aria-hidden="true"></span></span>
        <div>
          <p class="tl-title">${d.title}<time>${fmtDate(ev.returnValues.timestamp)}</time></p>
          ${d.body ? `<p class="tl-body">${d.body}</p>` : ""}
          <p class="tl-meta">${inherited ? `Sur le lot d'origine #${from}. ` : ""}Bloc ${ev.blockNumber}, transaction <code title="${ev.transactionHash}">${shortAddr(ev.transactionHash)}</code></p>
        </div>
      </li>`);
    }

    const events = journey.map((j) => j.ev);
    const incidents = events.filter((e) => e.event === "IncidentReported").length;
    const handovers = events.filter((e) => e.event === "BatchReceived").length;
    const ancestry = lineage.slice(1).map((l) => lotLink(l.id)).join(", issu du ");

    out.innerHTML = `
      <div class="trace-grid">
        <section class="card lot-sheet" aria-label="Fiche du lot">
          <p class="product">${escapeHtml(b.productName)}</p>
          <p class="origin">${escapeHtml(b.origin)}</p>
          <span class="number">Lot #${b.id}, ${escapeHtml(b.batchNumber)}</span>
          ${b.monastirIP ? `<p class="ip-line">${ipBadge()}</p>` : ""}
          <dl class="details">
            <dt>Statut</dt><dd>${statusBadge(b.status)}</dd>
            <dt>Quantité</dt><dd>${b.quantity} litres</dd>
            ${b.variety ? `<dt>Variété</dt><dd>${escapeHtml(b.variety)}</dd>` : ""}
            ${b.delegation ? `<dt>Oliveraies</dt><dd>Délégation de ${escapeHtml(b.delegation)}</dd>` : ""}
            <dt>Trituration</dt><dd>${fmtDate(b.productionDate, false)}</dd>
            <dt>Campagne</dt><dd>${campaignOf(b.productionDate)}</dd>
            <dt>Producteur</dt><dd>${await who(b.producer)}</dd>
            <dt>Détenu par</dt><dd>${await who(b.currentHolder)}</dd>
            ${ancestry ? `<dt>Issu du</dt><dd>${ancestry}</dd>` : ""}
            ${children.length ? `<dt>Lots issus</dt><dd>${children.map(lotLink).join(", ")}</dd>` : ""}
            <dt>Remises confirmées</dt><dd>${handovers}</dd>
            <dt>Incidents</dt><dd>${incidents ? `<span class="badge off">${incidents} signalé${incidents > 1 ? "s" : ""}</span>` : "Aucun"}</dd>
          </dl>
          ${qc ? qualityBlock(quality, limits, b.id, quality ? await who(quality.analysis.laboratory) : "") : ""}
          <div class="share">
            <div class="qr-mini" aria-hidden="true">${qrSvg(lotUrl(b.id))}</div>
            <div>
              <p class="share-title">Partager ce parcours</p>
              <p class="muted">Le QR code mène à cette page.</p>
              <button type="button" class="btn btn-ghost" data-label>Afficher l'étiquette</button>
            </div>
          </div>
        </section>
        <section class="card" aria-labelledby="journey-title">
          <h2 id="journey-title">Parcours du lot</h2>
          ${lineage.length > 1 ? `<p class="hint">Ce lot provient d'une division. Son parcours commence avec celui de son lot d'origine.</p>` : ""}
          <ol class="timeline">${items.join("")}</ol>
        </section>
      </div>`;
    out.querySelector("[data-label]").addEventListener("click", () => showLabel(b));
  } catch (e) {
    const msg = errMsg(e);
    out.innerHTML = /does not exist|n'existe pas/.test(msg)
      ? `<section class="card"><h2>Aucun lot #${escapeHtml(id)}</h2><p class="hint">Vérifiez le numéro imprimé sur l'étiquette, puis réessayez.</p></section>`
      : `<section class="card error"><h2>Lecture impossible</h2><p>${escapeHtml(msg)}</p></section>`;
  }
}

async function main() {
  // MetaMask si présent (lecture sans connexion), sinon RPC Ganache direct.
  const provider = hasMetaMask() ? window.ethereum : READ_ONLY_RPC;
  try {
    contracts = await loadContracts(provider);
  } catch (e) {
    $("result").innerHTML = `<section class="card error"><h2>Blockchain injoignable</h2><p>${escapeHtml(e.message)}</p></section>`;
    return;
  }

  $("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("batch-id").value.trim();
    if (id) {
      history.replaceState(null, "", `?id=${id}`);
      search(id);
    }
  });
  $("show-status").addEventListener("change", () => $("batch-id").value && search($("batch-id").value));

  const id = new URLSearchParams(location.search).get("id");
  if (id) {
    $("batch-id").value = id;
    search(id);
  }
}

main();

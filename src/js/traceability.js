// Page publique : recherche d'un lot et reconstruction de son parcours à partir des événements.
import { ROLES, STATUSES, statusBadge, fmtDate, shortAddr, escapeHtml, errMsg } from "./app.js";
import { hasMetaMask } from "./wallet.js";
import { loadContracts, readBatch, readActor, READ_ONLY_RPC } from "./contract.js";

const $ = (id) => document.getElementById(id);
const EVENTS = ["BatchCreated", "BatchTransferred", "BatchReceived", "BatchRejected", "IncidentReported", "BatchStatusUpdated"];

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
    case "BatchStatusUpdated": {
      const s = Number(v.status);
      return { cls: s === 3 ? "tl-sale" : "tl-status", title: s === 3 ? "Mis en vente" : `Statut : ${STATUSES[s].toLowerCase()}`, body: "" };
    }
    default:
      return { cls: "tl-status", title: ev.event, body: "" };
  }
}

async function search(id) {
  const out = $("result");
  out.innerHTML = `<section class="card"><div class="skeleton"></div><div class="skeleton"></div></section>`;
  try {
    const b = await readBatch(contracts.supplyChain, id);

    const lists = await Promise.all(
      EVENTS.map((name) =>
        contracts.supplyChain.getPastEvents(name, { filter: { batchId: id }, fromBlock: 0, toBlock: "latest" })
      )
    );
    const events = lists
      .flat()
      .sort((a, c) => Number(a.blockNumber) - Number(c.blockNumber) || Number(a.logIndex) - Number(c.logIndex));

    const showStatus = $("show-status").checked;
    const items = [];
    for (const ev of events) {
      const isSale = ev.event === "BatchStatusUpdated" && Number(ev.returnValues.status) === 3;
      if (ev.event === "BatchStatusUpdated" && !isSale && !showStatus) continue;
      const d = await describe(ev);
      items.push(`<li class="${d.cls}">
        <span class="tl-node"><span class="leaf" aria-hidden="true"></span></span>
        <div>
          <p class="tl-title">${d.title}<time>${fmtDate(ev.returnValues.timestamp)}</time></p>
          ${d.body ? `<p class="tl-body">${d.body}</p>` : ""}
          <p class="tl-meta">Bloc ${ev.blockNumber}, transaction <code title="${ev.transactionHash}">${shortAddr(ev.transactionHash)}</code></p>
        </div>
      </li>`);
    }

    const incidents = events.filter((e) => e.event === "IncidentReported").length;
    const handovers = events.filter((e) => e.event === "BatchReceived").length;

    out.innerHTML = `
      <div class="trace-grid">
        <section class="card lot-sheet" aria-label="Fiche du lot">
          <p class="product">${escapeHtml(b.productName)}</p>
          <p class="origin">${escapeHtml(b.origin)}</p>
          <span class="number">Lot #${b.id}, ${escapeHtml(b.batchNumber)}</span>
          <dl class="details">
            <dt>Statut</dt><dd>${statusBadge(b.status)}</dd>
            <dt>Quantité</dt><dd>${b.quantity} litres</dd>
            <dt>Trituration</dt><dd>${fmtDate(b.productionDate, false)}</dd>
            <dt>Producteur</dt><dd>${await who(b.producer)}</dd>
            <dt>Détenu par</dt><dd>${await who(b.currentHolder)}</dd>
            <dt>Remises confirmées</dt><dd>${handovers}</dd>
            <dt>Incidents</dt><dd>${incidents ? `<span class="badge off">${incidents} signalé${incidents > 1 ? "s" : ""}</span>` : "Aucun"}</dd>
          </dl>
        </section>
        <section class="card" aria-labelledby="journey-title">
          <h2 id="journey-title">Parcours du lot</h2>
          <ol class="timeline">${items.join("")}</ol>
        </section>
      </div>`;
  } catch (e) {
    const msg = errMsg(e);
    out.innerHTML = /does not exist/.test(msg)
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

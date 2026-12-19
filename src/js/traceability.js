// Page publique : recherche d'un lot et reconstruction de son parcours à partir des événements.
import { ROLES, STATUSES, statusBadge, roleBadge, fmtDate, shortAddr, escapeHtml, errMsg } from "./app.js";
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

async function who(addr) {
  const a = await actor(addr);
  return `<strong>${escapeHtml(a.name || shortAddr(addr))}</strong> ${roleBadge(a.role)} <small class="muted" title="${addr}">${shortAddr(addr)}</small>`;
}

async function describe(ev) {
  const v = ev.returnValues;
  switch (ev.event) {
    case "BatchCreated":
      return { icon: "🌱", title: "Lot créé", body: `par ${await who(v.producer)}` };
    case "BatchTransferred":
      return { icon: "📤", title: "Transfert initié", body: `${await who(v.from)} → ${await who(v.to)}` };
    case "BatchReceived":
      return { icon: "📥", title: "Réception confirmée", body: `par ${await who(v.to)} (de ${await who(v.from)})` };
    case "BatchRejected":
      return { icon: "⛔", title: "Transfert rejeté", body: `par ${await who(v.to)} — motif : « ${escapeHtml(v.reason)} »`, cls: "warn" };
    case "IncidentReported":
      return { icon: "⚠️", title: "Incident signalé", body: `par ${await who(v.reporter)} : « ${escapeHtml(v.description)} »`, cls: "warn" };
    case "BatchStatusUpdated":
      return { icon: "🔄", title: `Statut : ${STATUSES[Number(v.status)]}`, body: "", cls: "minor" };
    default:
      return { icon: "•", title: ev.event, body: "" };
  }
}

async function search(id) {
  const out = $("result");
  out.innerHTML = `<section class="card">Recherche du lot #${id}…</section>`;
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

    const showMinor = $("show-status").checked;
    const items = [];
    for (const ev of events) {
      if (ev.event === "BatchStatusUpdated" && !showMinor) continue;
      const d = await describe(ev);
      items.push(`<li class="${d.cls || ""}">
        <span class="tl-icon">${d.icon}</span>
        <div>
          <div class="tl-title">${d.title} <small class="muted">${fmtDate(ev.returnValues.timestamp)}</small></div>
          ${d.body ? `<div>${d.body}</div>` : ""}
          <small class="muted">bloc ${ev.blockNumber} · tx <code title="${ev.transactionHash}">${shortAddr(ev.transactionHash)}</code></small>
        </div>
      </li>`);
    }

    const incidents = events.filter((e) => e.event === "IncidentReported").length;
    const transfers = events.filter((e) => e.event === "BatchReceived").length;

    out.innerHTML = `
      <section class="card">
        <h2>${escapeHtml(b.productName)} <small class="muted">#${b.id} · ${escapeHtml(b.batchNumber)}</small></h2>
        <dl class="details">
          <dt>Statut</dt><dd>${statusBadge(b.status)}</dd>
          <dt>Origine</dt><dd>${escapeHtml(b.origin)}</dd>
          <dt>Quantité</dt><dd>${b.quantity}</dd>
          <dt>Production</dt><dd>${fmtDate(b.productionDate, false)}</dd>
          <dt>Producteur</dt><dd>${await who(b.producer)}</dd>
          <dt>Détenteur actuel</dt><dd>${await who(b.currentHolder)}</dd>
          <dt>Transferts confirmés</dt><dd>${transfers}</dd>
          <dt>Incidents</dt><dd>${incidents ? `<span class="badge off">${incidents}</span>` : "0"}</dd>
        </dl>
      </section>
      <section class="card">
        <h2>Parcours du produit</h2>
        <ol class="timeline">${items.join("")}</ol>
      </section>`;
  } catch (e) {
    const msg = errMsg(e);
    out.innerHTML = `<section class="card error"><p>${
      /does not exist/.test(msg) ? `Le lot #${escapeHtml(id)} n'existe pas.` : escapeHtml(msg)
    }</p></section>`;
  }
}

async function main() {
  // MetaMask si présent (lecture sans connexion), sinon RPC Ganache direct.
  const provider = hasMetaMask() ? window.ethereum : READ_ONLY_RPC;
  try {
    contracts = await loadContracts(provider);
  } catch (e) {
    $("result").innerHTML = `<section class="card error"><p>${escapeHtml(e.message)}</p></section>`;
    return;
  }

  const form = $("search-form");
  form.addEventListener("submit", (e) => {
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

// Blocs d'interface réutilisés par les tableaux de bord métier :
// transferts en attente, lots détenus, transfert, incidents, mise en vente.
import { ROLES, Role, nextRole, statusBadge, shortAddr, fmtDate, escapeHtml, sendTx } from "./app.js";
import { readBatch, readTransfer, readActor, listActors } from "./contract.js";

/** Section « Transferts en attente » : accepter / rejeter / signaler un incident. */
export async function renderPending(ctx, el) {
  const { supplyChain: sc, actorManagement: am, account } = ctx;
  const ids = (await sc.methods.getPendingFor(account).call()).map(Number);

  if (!ids.length) {
    el.innerHTML = `<p class="muted">Aucun transfert en attente.</p>`;
    return;
  }

  const rows = await Promise.all(
    ids.map(async (id) => {
      const [b, t] = await Promise.all([readBatch(sc, id), readTransfer(sc, id)]);
      const sender = await readActor(am, t.sender);
      return `<tr>
        <td>#${b.id}</td>
        <td>${escapeHtml(b.productName)}<br><small class="muted">${escapeHtml(b.batchNumber)}</small></td>
        <td>${b.quantity}</td>
        <td>${escapeHtml(sender.name)}<br><small class="muted">${ROLES[sender.role]} · ${shortAddr(t.sender)}</small></td>
        <td>${fmtDate(t.timestamp)}</td>
        <td class="actions">
          <button class="btn btn-success" data-accept="${id}">Accepter</button>
          <button class="btn btn-danger" data-reject="${id}">Rejeter</button>
          <button class="btn btn-ghost" data-incident="${id}">Incident</button>
        </td>
      </tr>`;
    })
  );

  el.innerHTML = `<table>
    <thead><tr><th>Lot</th><th>Produit</th><th>Qté</th><th>Expéditeur</th><th>Envoyé le</th><th></th></tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;

  el.querySelectorAll("[data-accept]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (await sendTx(sc.methods.acceptTransfer(btn.dataset.accept), account, `Réception du lot #${btn.dataset.accept}`)) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-reject]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const reason = prompt("Motif du rejet :", "Emballage endommagé");
      if (reason === null) return;
      if (await sendTx(sc.methods.rejectTransfer(btn.dataset.reject, reason), account, `Rejet du lot #${btn.dataset.reject}`)) ctx.refresh();
    })
  );
  bindIncidentButtons(ctx, el);
}

/**
 * Section « Lots détenus ».
 * @param opts.canTransfer  afficher le transfert vers le rôle suivant
 * @param opts.canSell      afficher « Mettre en vente » (détaillant)
 */
export async function renderHeld(ctx, el, { canTransfer = true, canSell = false } = {}) {
  const { supplyChain: sc, actorManagement: am, account, actor } = ctx;
  const ids = (await sc.methods.getBatchesHeldBy(account).call()).map(Number);

  if (!ids.length) {
    el.innerHTML = `<p class="muted">Aucun lot détenu actuellement.</p>`;
    return;
  }

  // Destinataires possibles : acteurs actifs du rôle suivant (ordre strict)
  const target = nextRole(actor.role);
  const receivers = canTransfer && target !== Role.NONE
    ? (await listActors(am)).filter((a) => a.role === target && a.active)
    : [];
  const options = receivers.length
    ? receivers.map((r) => `<option value="${r.address}">${escapeHtml(r.name)} — ${escapeHtml(r.organization)} (${shortAddr(r.address)})</option>`).join("")
    : `<option value="">Aucun ${ROLES[target] || "destinataire"} actif</option>`;

  const batches = await Promise.all(ids.map((id) => readBatch(sc, id)));
  const rows = batches.map((b) => {
    const transferable = b.status === 0 || b.status === 2; // CREATED ou RECEIVED
    let actions = "";
    if (canTransfer && transferable) {
      actions += `<select data-receiver="${b.id}">${options}</select>
        <button class="btn" data-transfer="${b.id}" ${receivers.length ? "" : "disabled"}>Transférer</button>`;
    }
    if (canSell && b.status === 2) actions += `<button class="btn btn-success" data-sell="${b.id}">Mettre en vente</button>`;
    if (b.status === 1) actions += `<span class="muted">Transfert en attente…</span>`;
    actions += ` <button class="btn btn-ghost" data-incident="${b.id}">Incident</button>`;
    actions += ` <a class="btn btn-ghost" href="traceability.html?id=${b.id}">Historique</a>`;

    return `<tr>
      <td>#${b.id}</td>
      <td>${escapeHtml(b.productName)}<br><small class="muted">${escapeHtml(b.batchNumber)}</small></td>
      <td>${escapeHtml(b.origin)}</td>
      <td>${b.quantity}</td>
      <td>${fmtDate(b.productionDate, false)}</td>
      <td>${statusBadge(b.status)}</td>
      <td class="actions">${actions}</td>
    </tr>`;
  });

  el.innerHTML = `<table>
    <thead><tr><th>Lot</th><th>Produit</th><th>Origine</th><th>Qté</th><th>Production</th><th>Statut</th><th></th></tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;

  el.querySelectorAll("[data-transfer]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = btn.dataset.transfer;
      const to = el.querySelector(`[data-receiver="${id}"]`).value;
      if (!to) return;
      if (await sendTx(sc.methods.initiateTransfer(id, to), account, `Transfert du lot #${id}`)) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-sell]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (await sendTx(sc.methods.markAvailableForSale(btn.dataset.sell), account, `Mise en vente du lot #${btn.dataset.sell}`)) ctx.refresh();
    })
  );
  bindIncidentButtons(ctx, el);
}

function bindIncidentButtons(ctx, el) {
  el.querySelectorAll("[data-incident]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const desc = prompt(`Décrire l'incident pour le lot #${btn.dataset.incident} :`);
      if (!desc) return;
      if (await sendTx(ctx.supplyChain.methods.reportIncident(btn.dataset.incident, desc), ctx.account, "Signalement d'incident")) ctx.refresh();
    })
  );
}

/** Mise en page standard : sections « En attente » + « Lots détenus ». */
export async function renderReceiverDashboard(ctx, container, heldOpts) {
  container.innerHTML = `
    <section class="card"><h2>Transferts en attente</h2><div id="pending">Chargement…</div></section>
    <section class="card"><h2>Lots détenus</h2><div id="held">Chargement…</div></section>`;
  await Promise.all([
    renderPending(ctx, container.querySelector("#pending")),
    renderHeld(ctx, container.querySelector("#held"), heldOpts),
  ]);
}

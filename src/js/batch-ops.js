// Blocs d'interface réutilisés par les tableaux de bord métier :
// transferts en attente, lots détenus, transfert, incidents, mise en vente.
import { ROLES, Role, nextRole, statusBadge, shortAddr, fmtDate, escapeHtml, sendTx } from "./app.js";
import { readBatch, readTransfer, readActor, listActors } from "./contract.js";

export const emptyState = (text) => `<div class="empty"><span class="leaf" aria-hidden="true"></span>${text}</div>`;
export const table = (head, rows) =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

/** Section « Transferts en attente » : accepter / rejeter / signaler un incident. */
export async function renderPending(ctx, el) {
  const { supplyChain: sc, actorManagement: am, account } = ctx;
  const ids = (await sc.methods.getPendingFor(account).call()).map(Number);

  if (!ids.length) {
    el.innerHTML = emptyState("Aucune livraison ne vous attend. Les lots qu'on vous envoie apparaîtront ici.");
    return;
  }

  const rows = await Promise.all(
    ids.map(async (id) => {
      const [b, t] = await Promise.all([readBatch(sc, id), readTransfer(sc, id)]);
      const sender = await readActor(am, t.sender);
      return `<tr>
        <td><strong>#${b.id}</strong><small>${escapeHtml(b.batchNumber)}</small></td>
        <td>${escapeHtml(b.productName)}<small>${escapeHtml(b.origin)}</small></td>
        <td>${b.quantity}</td>
        <td>${escapeHtml(sender.organization || sender.name)}<small title="${t.sender}">${ROLES[sender.role]}, ${shortAddr(t.sender)}</small></td>
        <td>${fmtDate(t.timestamp)}</td>
        <td class="actions">
          <button class="btn btn-ghost" data-incident="${id}">Signaler un incident</button>
          <button class="btn btn-danger" data-reject="${id}">Refuser</button>
          <button class="btn btn-success" data-accept="${id}">Accepter le lot</button>
        </td>
      </tr>`;
    })
  );

  el.innerHTML = table(["Lot", "Produit", "Quantité", "Expéditeur", "Envoyé le", ""], rows);

  el.querySelectorAll("[data-accept]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (await sendTx(sc.methods.acceptTransfer(btn.dataset.accept), account, `Lot #${btn.dataset.accept} accepté`)) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-reject]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const reason = prompt("Pourquoi refusez-vous ce lot ?", "Emballage endommagé");
      if (reason === null) return;
      if (await sendTx(sc.methods.rejectTransfer(btn.dataset.reject, reason), account, `Lot #${btn.dataset.reject} refusé`)) ctx.refresh();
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
    el.innerHTML = emptyState(
      actor.role === Role.PRODUCER
        ? "Vous n'avez encore aucun lot. Créez votre premier lot avec le formulaire ci-dessus."
        : "Vous ne détenez aucun lot pour le moment. Acceptez une livraison pour commencer."
    );
    return;
  }

  // Destinataires possibles : acteurs actifs du rôle suivant (ordre strict)
  const target = nextRole(actor.role);
  const receivers =
    canTransfer && target !== Role.NONE ? (await listActors(am)).filter((a) => a.role === target && a.active) : [];
  const options = receivers.length
    ? receivers.map((r) => `<option value="${r.address}">${escapeHtml(r.organization || r.name)}</option>`).join("")
    : `<option value="">Aucun ${ROLES[target].toLowerCase()} actif</option>`;

  const batches = await Promise.all(ids.map((id) => readBatch(sc, id)));
  const rows = batches.map((b) => {
    const transferable = b.status === 0 || b.status === 2; // CREATED ou RECEIVED
    let actions = `<a class="btn btn-ghost" href="traceability.html?id=${b.id}">Parcours</a>
      <button class="btn btn-ghost" data-incident="${b.id}">Signaler un incident</button>`;
    if (canTransfer && transferable) {
      actions += `<label class="visually-hidden" for="rcv-${b.id}">Destinataire du lot ${b.id}</label>
        <select id="rcv-${b.id}" data-receiver="${b.id}">${options}</select>
        <button class="btn" data-transfer="${b.id}" ${receivers.length ? "" : "disabled"}>Envoyer</button>`;
    }
    if (canSell && b.status === 2) actions += `<button class="btn" data-sell="${b.id}">Mettre en vente</button>`;

    return `<tr>
      <td><strong>#${b.id}</strong><small>${escapeHtml(b.batchNumber)}</small></td>
      <td>${escapeHtml(b.productName)}<small>${escapeHtml(b.origin)}</small></td>
      <td>${b.quantity}</td>
      <td>${fmtDate(b.productionDate, false)}</td>
      <td>${statusBadge(b.status)}</td>
      <td class="actions">${actions}</td>
    </tr>`;
  });

  el.innerHTML = table(["Lot", "Produit", "Quantité", "Production", "Statut", ""], rows);

  el.querySelectorAll("[data-transfer]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = btn.dataset.transfer;
      const to = el.querySelector(`[data-receiver="${id}"]`).value;
      if (!to) return;
      if (await sendTx(sc.methods.initiateTransfer(id, to), account, `Lot #${id} envoyé`)) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-sell]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      if (await sendTx(sc.methods.markAvailableForSale(btn.dataset.sell), account, `Lot #${btn.dataset.sell} mis en vente`)) ctx.refresh();
    })
  );
  bindIncidentButtons(ctx, el);
}

function bindIncidentButtons(ctx, el) {
  el.querySelectorAll("[data-incident]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const desc = prompt(`Décrivez l'incident sur le lot #${btn.dataset.incident} :`);
      if (!desc) return;
      if (await sendTx(ctx.supplyChain.methods.reportIncident(btn.dataset.incident, desc), ctx.account, "Incident signalé")) ctx.refresh();
    })
  );
}

/** Mise en page standard : « En attente » puis « Lots détenus ». */
export async function renderReceiverDashboard(ctx, container, heldOpts) {
  const next = nextRole(ctx.actor.role);
  const heldHint = heldOpts.canSell
    ? "Les lots reçus peuvent être mis en vente."
    : `Les lots reçus peuvent être envoyés à un ${ROLES[next].toLowerCase()}.`;

  container.innerHTML = `
    <section class="card">
      <h2>En attente de votre confirmation</h2>
      <p class="hint">Vérifiez le lot à la livraison avant de l'accepter. Tant que vous n'avez pas accepté, il reste chez l'expéditeur.</p>
      <div id="pending"><div class="skeleton"></div><div class="skeleton"></div></div>
    </section>
    <section class="card">
      <h2>Lots en votre possession</h2>
      <p class="hint">${heldHint}</p>
      <div id="held"><div class="skeleton"></div><div class="skeleton"></div></div>
    </section>`;
  await Promise.all([
    renderPending(ctx, container.querySelector("#pending")),
    renderHeld(ctx, container.querySelector("#held"), heldOpts),
  ]);
}

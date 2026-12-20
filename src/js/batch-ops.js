// Blocs d'interface réutilisés par les tableaux de bord métier :
// transferts en attente, lots détenus, transfert, découpage, incidents, mise en vente.
import { ROLES, Role, Status, nextRole, statusBadge, shortAddr, fmtDate, escapeHtml, sendTx, openDialog, governorateOf } from "./app.js";
import { readBatch, readTransfer, readActor, listActors } from "./contract.js";

export const emptyState = (text) => `<div class="empty"><span class="leaf" aria-hidden="true"></span>${text}</div>`;
export const table = (head, rows) =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

/** Cellule « Produit » : nom, puis variété et délégation (ou l'origine pour un ancien lot). */
const productCell = (b) => {
  const gov = governorateOf(b.delegation);
  const sub = b.variety ? `${b.variety}, ${b.delegation}${gov ? ` (${gov})` : ""}` : b.origin;
  return `<td>${escapeHtml(b.productName)}<small>${escapeHtml(sub)}${b.monastirIP ? "<br>IP Monastir" : ""}</small></td>`;
};

/** Cellule « Lot » : numéro, référence et éventuel lot d'origine. */
const lotCell = (b) =>
  `<td class="lot-cell"><strong>#${b.id}</strong><small>${escapeHtml(b.batchNumber)}</small>${
    b.parentId ? `<small>Issu du lot #${b.parentId}</small>` : ""
  }</td>`;

/** Menu « Plus d'actions » (bouton déroulant). */
const moreMenu = (items) =>
  `<details class="menu"><summary class="btn btn-ghost">Plus</summary><div class="menu-list">${items.join("")}</div></details>`;

// Ferme les menus ouverts lors d'un clic ailleurs ou sur une de leurs entrées
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.menu[open]").forEach((m) => {
    if (!m.contains(e.target) || e.target.closest(".menu-list")) m.open = false;
  });
});

// Le menu est en position fixe (pour ne pas être coupé par le tableau défilant) : on le cale sous son bouton
document.addEventListener(
  "toggle",
  (e) => {
    const m = e.target;
    if (!(m instanceof HTMLDetailsElement) || !m.classList.contains("menu") || !m.open) return;
    const r = m.querySelector("summary").getBoundingClientRect();
    const list = m.querySelector(".menu-list");
    const below = r.bottom + 6 + list.offsetHeight < window.innerHeight;
    list.style.top = `${below ? r.bottom + 6 : r.top - 6 - list.offsetHeight}px`;
    list.style.left = `${Math.max(8, r.right - list.offsetWidth)}px`;
  },
  true
);
window.addEventListener("scroll", () => document.querySelectorAll("details.menu[open]").forEach((m) => (m.open = false)), {
  passive: true,
});

// Extensions : d'autres modules peuvent ajouter des entrées au menu « Plus ».
const extraActions = [];
/** @param action { label, key, handler(ctx, batch) } */
export function registerBatchAction(action) {
  if (!extraActions.some((a) => a.key === action.key)) extraActions.push(action);
}

/** Section « Transferts en attente » : accepter / refuser / signaler un incident. */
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
        ${lotCell(b)}
        ${productCell(b)}
        <td>${b.quantity} L</td>
        <td>${escapeHtml(sender.organization || sender.name)}<small title="${t.sender}">${ROLES[sender.role]}, ${shortAddr(t.sender)}</small></td>
        <td>${fmtDate(t.timestamp)}</td>
        <td class="actions"><div class="row-actions">
          ${moreMenu([`<button type="button" data-incident="${id}">Signaler un incident</button>`, `<a href="traceability.html?id=${id}">Voir le parcours</a>`])}
          <button class="btn btn-danger" data-reject="${id}">Refuser</button>
          <button class="btn btn-success" data-accept="${id}">Accepter le lot</button>
        </div></td>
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
      const id = btn.dataset.reject;
      const data = await openDialog({
        title: `Refuser le lot #${id}`,
        intro: "Le lot restera chez l'expéditeur. Le motif sera visible dans le parcours public du lot.",
        body: `<label>Motif du refus
          <select name="preset">
            <option>Emballage endommagé</option>
            <option>Quantité non conforme</option>
            <option>Température non respectée</option>
            <option>Documents manquants</option>
            <option value="">Autre motif…</option>
          </select></label>
          <label>Précisions (facultatif)<input name="details" maxlength="200" placeholder="Ex. 3 bidons fissurés"></label>`,
        confirm: "Refuser le lot",
        danger: true,
      });
      if (!data) return;
      const reason = [data.get("preset"), data.get("details").trim()].filter(Boolean).join(" : ") || "Motif non précisé";
      if (await sendTx(sc.methods.rejectTransfer(id, reason), account, `Lot #${id} refusé`)) ctx.refresh();
    })
  );
  bindIncidentButtons(ctx, el);
}

/**
 * Section « Lots détenus ».
 * @param opts.canTransfer  afficher l'envoi vers le rôle suivant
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
  const byId = new Map(batches.map((b) => [b.id, b]));

  const rows = batches.map((b) => {
    const movable = b.status === Status.CREATED || b.status === Status.RECEIVED;
    const menu = [
      `<a href="traceability.html?id=${b.id}">Voir le parcours</a>`,
      movable ? `<button type="button" data-split="${b.id}">Diviser le lot</button>` : "",
      ...extraActions.map((a) => `<button type="button" data-extra="${a.key}" data-id="${b.id}">${a.label}</button>`),
      `<button type="button" data-incident="${b.id}">Signaler un incident</button>`,
    ].filter(Boolean);

    let actions = moreMenu(menu);
    if (canTransfer && movable) {
      actions += `<span class="send-group"><label class="visually-hidden" for="rcv-${b.id}">Destinataire du lot ${b.id}</label>
        <select id="rcv-${b.id}" data-receiver="${b.id}">${options}</select>
        <button class="btn" data-transfer="${b.id}" ${receivers.length ? "" : "disabled"}>Envoyer</button></span>`;
    }
    if (canSell && b.status === Status.RECEIVED) actions += `<button class="btn" data-sell="${b.id}">Mettre en vente</button>`;
    if (b.status === Status.IN_TRANSIT) actions += `<span class="muted">En attente du destinataire</span>`;

    return `<tr>
      ${lotCell(b)}
      ${productCell(b)}
      <td>${b.quantity} L</td>
      <td>${fmtDate(b.productionDate, false)}</td>
      <td>${statusBadge(b.status)}</td>
      <td class="actions"><div class="row-actions">${actions}</div></td>
    </tr>`;
  });

  el.innerHTML = table(["Lot", "Produit", "Quantité", "Trituration", "Statut", ""], rows);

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
  el.querySelectorAll("[data-split]").forEach((btn) =>
    btn.addEventListener("click", () => splitDialog(ctx, byId.get(Number(btn.dataset.split))))
  );
  el.querySelectorAll("[data-extra]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const action = extraActions.find((a) => a.key === btn.dataset.extra);
      action?.handler(ctx, byId.get(Number(btn.dataset.id)));
    })
  );
  bindIncidentButtons(ctx, el);
}

/** Boîte de dialogue de découpage d'un lot en lots enfants. */
async function splitDialog(ctx, batch) {
  const row = (i) => `<div class="split-row">
      <label>Numéro du nouveau lot<input name="number" required value="${escapeHtml(batch.batchNumber)}-${String(i).padStart(2, "0")}"></label>
      <label>Quantité (L)<input name="qty" type="number" min="1" required value=""></label>
      <button type="button" class="btn btn-ghost" data-remove aria-label="Retirer cette ligne">Retirer</button>
    </div>`;

  let count = 1;
  const data = await openDialog({
    title: `Diviser le lot #${batch.id}`,
    intro: `Utile pour la mise en bouteille ou le reconditionnement. Chaque nouveau lot garde l'origine et l'historique du lot #${batch.id}, et pourra être envoyé séparément.`,
    body: `<div class="split-rows">${row(1)}</div>
      <button type="button" class="btn btn-ghost" data-add>Ajouter un lot</button>
      <p class="split-total" aria-live="polite"></p>`,
    confirm: "Diviser le lot",
    onOpen: (dlg) => {
      const rows = dlg.querySelector(".split-rows");
      const total = dlg.querySelector(".split-total");
      const submit = dlg.querySelector('button[value="ok"]');
      const update = () => {
        const used = [...dlg.querySelectorAll('input[name="qty"]')].reduce((s, i) => s + (Number(i.value) || 0), 0);
        const left = batch.quantity - used;
        total.innerHTML =
          left >= 0
            ? `Il restera <strong>${left} L</strong> dans le lot #${batch.id}.${left === 0 ? " Le lot d'origine sera entièrement réparti." : ""}`
            : `<span class="error-text">Vous dépassez de ${-left} L la quantité disponible (${batch.quantity} L).</span>`;
        submit.disabled = left < 0;
        rows.querySelectorAll("[data-remove]").forEach((b) => (b.hidden = rows.children.length === 1));
      };
      dlg.querySelector("[data-add]").addEventListener("click", () => {
        rows.insertAdjacentHTML("beforeend", row(++count));
        update();
      });
      rows.addEventListener("click", (e) => {
        if (e.target.matches("[data-remove]")) {
          e.target.closest(".split-row").remove();
          update();
        }
      });
      rows.addEventListener("input", update);
      update();
    },
  });
  if (!data) return;

  const numbers = data.getAll("number").map((n) => n.trim());
  const quantities = data.getAll("qty").map(Number);
  const tx = ctx.supplyChain.methods.splitBatch(batch.id, quantities, numbers);
  if (await sendTx(tx, ctx.account, `Lot #${batch.id} divisé en ${numbers.length} lot${numbers.length > 1 ? "s" : ""}`)) ctx.refresh();
}

function bindIncidentButtons(ctx, el) {
  el.querySelectorAll("[data-incident]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const id = btn.dataset.incident;
      const data = await openDialog({
        title: `Signaler un incident sur le lot #${id}`,
        intro: "L'incident sera inscrit définitivement dans le parcours public du lot.",
        body: `<label>Type d'incident
          <select name="type">
            <option>Température anormale</option>
            <option>Emballage abîmé</option>
            <option>Retard de livraison</option>
            <option>Fuite ou perte</option>
            <option>Autre</option>
          </select></label>
          <label>Description<input name="details" required maxlength="200" placeholder="Ex. 31 °C relevés dans le camion pendant 2 h"></label>`,
        confirm: "Signaler l'incident",
      });
      if (!data) return;
      const desc = `${data.get("type")} : ${data.get("details").trim()}`;
      if (await sendTx(ctx.supplyChain.methods.reportIncident(id, desc), ctx.account, "Incident signalé")) ctx.refresh();
    })
  );
}

/** Mise en page standard : « En attente » puis « Lots détenus ». */
export async function renderReceiverDashboard(ctx, container, heldOpts) {
  const next = nextRole(ctx.actor.role);
  const heldHint = heldOpts.canSell
    ? "Mettez en vente les lots reçus, ou divisez-les d'abord en lots plus petits."
    : `Envoyez les lots reçus à un ${ROLES[next].toLowerCase()}, ou divisez-les d'abord en lots plus petits.`;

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

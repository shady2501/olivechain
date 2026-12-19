// Tableau de bord Administrateur : enregistrer et activer/désactiver les acteurs.
import { ROLES, roleBadge, shortAddr, escapeHtml, sendTx } from "./app.js";
import { listActors } from "./contract.js";

export async function render(ctx, container) {
  const { actorManagement: am, account, web3 } = ctx;

  container.innerHTML = `
    <section class="card">
      <h2>Enregistrer un participant</h2>
      <form id="register-form" class="form-grid">
        <label>Adresse Ethereum<input name="address" placeholder="0x…" required></label>
        <label>Nom<input name="name" placeholder="Ahmed" required></label>
        <label>Organisation<input name="organization" placeholder="Huilerie du Sahel"></label>
        <label>Rôle
          <select name="role">
            ${ROLES.map((r, i) => (i === 0 ? "" : `<option value="${i}" ${i === 2 ? "selected" : ""}>${r}</option>`)).join("")}
          </select>
        </label>
        <button class="btn" type="submit">Enregistrer</button>
      </form>
    </section>
    <section class="card">
      <h2>Participants</h2>
      <div id="actors">Chargement…</div>
    </section>`;

  container.querySelector("#register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const address = f.get("address").trim();
    if (!web3.utils.isAddress(address)) {
      alert("Adresse Ethereum invalide.");
      return;
    }
    const tx = am.methods.registerActor(address, f.get("name").trim(), f.get("organization").trim(), f.get("role"));
    if (await sendTx(tx, account, "Enregistrement du participant")) ctx.refresh();
  });

  const actors = await listActors(am);
  const rows = actors.map((a) => {
    const self = a.address.toLowerCase() === account.toLowerCase();
    const btn = self
      ? `<span class="muted">vous</span>`
      : a.active
        ? `<button class="btn btn-danger" data-deactivate="${a.address}">Désactiver</button>`
        : `<button class="btn btn-success" data-activate="${a.address}">Activer</button>`;
    return `<tr>
      <td>${escapeHtml(a.name)}</td>
      <td>${escapeHtml(a.organization)}</td>
      <td>${roleBadge(a.role)}</td>
      <td title="${a.address}"><code>${shortAddr(a.address)}</code></td>
      <td>${a.active ? `<span class="badge ok">Actif</span>` : `<span class="badge off">Inactif</span>`}</td>
      <td>${btn}</td>
    </tr>`;
  });

  const el = container.querySelector("#actors");
  el.innerHTML = `<table>
    <thead><tr><th>Nom</th><th>Organisation</th><th>Rôle</th><th>Adresse</th><th>Statut</th><th></th></tr></thead>
    <tbody>${rows.join("")}</tbody></table>`;

  el.querySelectorAll("[data-deactivate]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (await sendTx(am.methods.deactivateActor(b.dataset.deactivate), account, "Désactivation")) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-activate]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (await sendTx(am.methods.activateActor(b.dataset.activate), account, "Activation")) ctx.refresh();
    })
  );
}

// Tableau de bord Administrateur : acteurs de la filière et délégations de l'indication de provenance.
import { ROLES, roleBadge, shortAddr, escapeHtml, sendTx, toast, SAHEL_DELEGATIONS, IP_MONASTIR } from "./app.js";
import { listActors } from "./contract.js";
import { table } from "./batch-ops.js";

export async function render(ctx, container) {
  const { actorManagement: am, account, web3 } = ctx;

  container.innerHTML = `
    <section class="card feature">
      <h2>Nouveau participant</h2>
      <p class="hint">Le rôle détermine les opérations que le contrat autorisera pour cette adresse.</p>
      <form id="register-form" class="form-grid">
        <label>Adresse Ethereum<input name="address" placeholder="0x…" required autocomplete="off" spellcheck="false"></label>
        <label>Nom du contact<input name="name" placeholder="Ahmed" required></label>
        <label>Organisation<input name="organization" placeholder="Huilerie du Sahel"></label>
        <label>Rôle
          <select name="role">
            ${ROLES.map((r, i) => (i === 0 ? "" : `<option value="${i}" ${i === 2 ? "selected" : ""}>${r}</option>`)).join("")}
          </select>
        </label>
        <button class="btn btn-lg" type="submit">Enregistrer le participant</button>
      </form>
    </section>
    <section class="card">
      <h2>Participants enregistrés</h2>
      <p class="hint">Un participant désactivé ne peut plus effectuer aucune opération.</p>
      <div id="actors"><div class="skeleton"></div><div class="skeleton"></div></div>
    </section>
    <section class="card">
      <h2>Indication de provenance « ${IP_MONASTIR} »</h2>
      <p class="hint">Un producteur ne peut revendiquer l'indication que pour un lot de variété Chemlali issu d'une délégation de cette liste. Tenez-la à jour selon le cahier des charges officiel.</p>
      <div id="ip"><div class="skeleton"></div></div>
    </section>`;

  container.querySelector("#register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const address = f.get("address").trim();
    if (!web3.utils.isAddress(address)) {
      toast("Cette adresse Ethereum n'est pas valide. Elle commence par 0x et compte 42 caractères.", "error");
      return;
    }
    const tx = am.methods.registerActor(address, f.get("name").trim(), f.get("organization").trim(), f.get("role"));
    if (await sendTx(tx, account, "Participant enregistré")) ctx.refresh();
  });

  renderIpDelegations(ctx, container.querySelector("#ip"));

  const actors = await listActors(am);
  const rows = actors.map((a) => {
    const self = a.address.toLowerCase() === account.toLowerCase();
    const btn = self
      ? `<span class="muted">Vous</span>`
      : a.active
        ? `<button class="btn btn-danger" data-deactivate="${a.address}">Désactiver</button>`
        : `<button class="btn btn-success" data-activate="${a.address}">Réactiver</button>`;
    return `<tr>
      <td>${escapeHtml(a.organization || "—")}<small>${escapeHtml(a.name)}</small></td>
      <td>${roleBadge(a.role)}</td>
      <td title="${a.address}"><code>${shortAddr(a.address)}</code></td>
      <td>${a.active ? `<span class="badge ok">Actif</span>` : `<span class="badge off">Inactif</span>`}</td>
      <td class="actions"><div class="row-actions">${btn}</div></td>
    </tr>`;
  });

  const el = container.querySelector("#actors");
  el.innerHTML = table(["Organisation", "Rôle", "Adresse", "Statut", ""], rows);

  el.querySelectorAll("[data-deactivate]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (await sendTx(am.methods.deactivateActor(b.dataset.deactivate), account, "Participant désactivé")) ctx.refresh();
    })
  );
  el.querySelectorAll("[data-activate]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (await sendTx(am.methods.activateActor(b.dataset.activate), account, "Participant réactivé")) ctx.refresh();
    })
  );
}

/** Liste des délégations autorisées pour l'indication de provenance, avec ajout et retrait. */
async function renderIpDelegations(ctx, el) {
  const { supplyChain: sc, account } = ctx;
  const allowed = await sc.methods.getMonastirIPDelegations().call();
  const candidates = SAHEL_DELEGATIONS.Monastir.filter((d) => !allowed.includes(d));

  el.innerHTML = `
    <ul class="chip-list">
      ${
        allowed.length
          ? allowed
              .map(
                (d) => `<li class="chip">${escapeHtml(d)}
                  <button type="button" class="chip-remove" data-remove="${escapeHtml(d)}" aria-label="Retirer ${escapeHtml(d)}" title="Retirer">×</button></li>`
              )
              .join("")
          : `<li class="muted">Aucune délégation autorisée pour l'instant.</li>`
      }
    </ul>
    <form class="inline-form" data-add>
      <label>Ajouter une délégation
        <input name="delegation" list="ip-candidates" placeholder="Ksar Hellal" required>
      </label>
      <datalist id="ip-candidates">${candidates.map((d) => `<option value="${escapeHtml(d)}"></option>`).join("")}</datalist>
      <button class="btn" type="submit">Autoriser</button>
    </form>`;

  el.querySelectorAll("[data-remove]").forEach((b) =>
    b.addEventListener("click", async () => {
      const tx = sc.methods.setMonastirIPDelegation(b.dataset.remove, false);
      if (await sendTx(tx, account, `Délégation ${b.dataset.remove} retirée`)) ctx.refresh();
    })
  );
  el.querySelector("[data-add]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = new FormData(e.target).get("delegation").trim();
    if (await sendTx(sc.methods.setMonastirIPDelegation(d, true), account, `Délégation ${d} autorisée`)) ctx.refresh();
  });
}

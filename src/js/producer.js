// Tableau de bord Producteur : créer des lots, les lister et les confier au transporteur.
import { sendTx, escapeHtml, VARIETIES, SAHEL_DELEGATIONS, governorateOf, campaignOf, IP_MONASTIR } from "./app.js";
import { renderHeld } from "./batch-ops.js";

const toTimestamp = (isoDate) => Math.floor(Date.parse(isoDate) / 1000); // minuit UTC

export async function render(ctx, container) {
  const { supplyChain: sc, account } = ctx;
  const today = new Date().toISOString().slice(0, 10);
  const ipDelegations = await sc.methods.getMonastirIPDelegations().call();

  const varietyOptions = VARIETIES.map((v) => `<option>${escapeHtml(v)}</option>`).join("");
  const delegationOptions = Object.entries(SAHEL_DELEGATIONS)
    .map(
      ([gov, list]) =>
        `<optgroup label="Gouvernorat de ${gov}">${list.map((d) => `<option>${escapeHtml(d)}</option>`).join("")}</optgroup>`
    )
    .join("");

  container.innerHTML = `
    <section class="card feature">
      <h2>Nouveau lot</h2>
      <p class="hint">Le numéro de lot doit être unique. Il figurera sur l'étiquette des bouteilles.</p>
      <form id="batch-form" class="form-grid form-top">
        <label>Produit<input name="productName" value="Huile d'olive extra vierge" required></label>
        <label>Numéro de lot<input name="batchNumber" placeholder="SOU-2026-001" required></label>
        <label>Variété<select name="variety" required>${varietyOptions}</select></label>
        <label>Délégation des oliveraies<select name="delegation" required>${delegationOptions}</select></label>
        <label>Quantité (litres)<input name="quantity" type="number" min="1" value="500" required></label>
        <label>Date de trituration<input name="productionDate" type="date" value="${today}" required>
          <small class="field-note" data-campaign></small></label>
        <div class="ip-claim">
          <label class="check"><input type="checkbox" name="monastirIP"> Revendiquer l'indication de provenance « ${IP_MONASTIR} »</label>
          <p class="field-note" data-ip-note></p>
        </div>
        <button class="btn btn-lg" type="submit">Enregistrer le lot</button>
      </form>
    </section>
    <section class="card">
      <h2>Lots en votre possession</h2>
      <p class="hint">Envoyez un lot à un transporteur. Il restera chez vous tant que celui-ci n'aura pas confirmé la prise en charge.</p>
      <div id="held"><div class="skeleton"></div><div class="skeleton"></div></div>
    </section>`;

  const form = container.querySelector("#batch-form");
  const ipBox = form.elements.monastirIP;
  const ipNote = form.querySelector("[data-ip-note]");
  const campaignNote = form.querySelector("[data-campaign]");

  // Les règles de l'indication de provenance sont vérifiées par le contrat ;
  // le formulaire les explique avant l'envoi.
  const update = () => {
    const variety = form.elements.variety.value;
    const delegation = form.elements.delegation.value;
    const date = form.elements.productionDate.value;
    campaignNote.textContent = date ? `Campagne oléicole ${campaignOf(toTimestamp(date))}` : "";

    let reason = "";
    if (variety !== "Chemlali") reason = "Réservée à la variété Chemlali.";
    else if (!ipDelegations.includes(delegation))
      reason = ipDelegations.length
        ? `Réservée aux délégations autorisées : ${ipDelegations.join(", ")}.`
        : "Aucune délégation n'est encore autorisée par l'administrateur.";
    ipBox.disabled = Boolean(reason);
    if (reason) ipBox.checked = false;
    ipNote.textContent = reason || "Ce lot remplit les conditions : variété Chemlali, délégation autorisée.";
  };
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  update();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const delegation = f.get("delegation");
    const origin = `${governorateOf(delegation)}, Sahel, Tunisia`;
    const tx = sc.methods.createBatch(
      f.get("productName").trim(),
      f.get("batchNumber").trim(),
      origin,
      f.get("quantity"),
      toTimestamp(f.get("productionDate")),
      [f.get("variety"), delegation, f.get("monastirIP") === "on"]
    );
    if (await sendTx(tx, account, "Lot enregistré")) ctx.refresh();
  });

  await renderHeld(ctx, container.querySelector("#held"), { canTransfer: true });
}

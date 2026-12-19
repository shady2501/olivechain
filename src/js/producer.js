// Tableau de bord Producteur : créer des lots, les lister et les confier au transporteur.
import { sendTx } from "./app.js";
import { renderHeld } from "./batch-ops.js";

export async function render(ctx, container) {
  const { supplyChain: sc, account } = ctx;
  const today = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <section class="card feature">
      <h2>Nouveau lot</h2>
      <p class="hint">Le numéro de lot doit être unique. Il figurera sur l'étiquette des bouteilles.</p>
      <form id="batch-form" class="form-grid">
        <label>Produit<input name="productName" value="Huile d'olive extra vierge" required></label>
        <label>Numéro de lot<input name="batchNumber" placeholder="SOU-2026-001" required></label>
        <label>Origine<input name="origin" value="Sousse, Sahel, Tunisia" list="origins" required></label>
        <label>Quantité (litres)<input name="quantity" type="number" min="1" value="500" required></label>
        <label>Date de trituration<input name="productionDate" type="date" value="${today}" required></label>
        <button class="btn btn-lg" type="submit">Enregistrer le lot</button>
      </form>
      <datalist id="origins">
        <option value="Sousse, Sahel, Tunisia"></option>
        <option value="Monastir, Sahel, Tunisia"></option>
        <option value="Mahdia, Sahel, Tunisia"></option>
      </datalist>
    </section>
    <section class="card">
      <h2>Lots en votre possession</h2>
      <p class="hint">Envoyez un lot à un transporteur. Il restera chez vous tant que celui-ci n'aura pas confirmé la prise en charge.</p>
      <div id="held"><div class="skeleton"></div><div class="skeleton"></div></div>
    </section>`;

  container.querySelector("#batch-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    // Date -> timestamp Unix (secondes, minuit UTC)
    const productionDate = Math.floor(Date.parse(f.get("productionDate")) / 1000);
    const tx = sc.methods.createBatch(
      f.get("productName").trim(),
      f.get("batchNumber").trim(),
      f.get("origin").trim(),
      f.get("quantity"),
      productionDate
    );
    if (await sendTx(tx, account, "Lot enregistré")) ctx.refresh();
  });

  await renderHeld(ctx, container.querySelector("#held"), { canTransfer: true });
}

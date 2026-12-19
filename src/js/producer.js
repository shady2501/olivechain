// Tableau de bord Producteur : créer des lots, les lister et les transférer au transporteur.
import { sendTx } from "./app.js";
import { renderHeld } from "./batch-ops.js";

export async function render(ctx, container) {
  const { supplyChain: sc, account } = ctx;
  const today = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <section class="card">
      <h2>Créer un lot</h2>
      <form id="batch-form" class="form-grid">
        <label>Produit<input name="productName" value="Olive Oil" required></label>
        <label>Numéro de lot<input name="batchNumber" placeholder="OLIVE-001" required></label>
        <label>Origine<input name="origin" value="Sousse, Sahel, Tunisia" required></label>
        <label>Quantité<input name="quantity" type="number" min="1" value="500" required></label>
        <label>Date de production<input name="productionDate" type="date" value="${today}" required></label>
        <button class="btn" type="submit">Créer le lot</button>
      </form>
    </section>
    <section class="card">
      <h2>Mes lots</h2>
      <div id="held">Chargement…</div>
    </section>`;

  container.querySelector("#batch-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    // Date -> timestamp Unix (secondes, UTC minuit)
    const productionDate = Math.floor(Date.parse(f.get("productionDate")) / 1000);
    const tx = sc.methods.createBatch(
      f.get("productName").trim(),
      f.get("batchNumber").trim(),
      f.get("origin").trim(),
      f.get("quantity"),
      productionDate
    );
    if (await sendTx(tx, account, "Création du lot")) ctx.refresh();
  });

  await renderHeld(ctx, container.querySelector("#held"), { canTransfer: true });
}

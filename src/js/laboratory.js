// Tableau de bord Laboratoire : enregistrer l'analyse d'un lot et consulter ses analyses.
import { sendTx, escapeHtml, fmtDate } from "./app.js";
import { readBatch } from "./contract.js";
import { emptyState, table } from "./batch-ops.js";
import { MEASURES, Grade, gradeBadge, toFixedInt, readLimits, GRADE_HELP } from "./quality.js";

export async function render(ctx, container) {
  const { supplyChain: sc, qualityControl: qc, account } = ctx;

  if (!qc) {
    container.innerHTML = `<section class="card error"><h2>Contrat qualité introuvable</h2>
      <p>Le contrat QualityControl n'est pas déployé sur ce réseau. Lancez <code>npm run migrate</code>.</p></section>`;
    return;
  }

  const limits = await readLimits(qc, Grade.EXTRA_VIRGIN);
  const measureFields = MEASURES.map(
    (m) => `<label><span>${m.label}${m.unit ? ` <span class="unit">(${m.unit})</span>` : ""}</span>
        <input name="${m.key}" inputmode="decimal" placeholder="${m.example}" required
          pattern="${m.signed ? "-?" : ""}[0-9]+([.,][0-9]+)?" autocomplete="off"></label>`
  ).join("");

  container.innerHTML = `
    <section class="card feature">
      <h2>Nouvelle analyse</h2>
      <p class="hint">Saisissez les résultats du rapport. Le contrat calcule la catégorie selon les critères du Conseil oléicole international.</p>
      <form id="analysis-form" class="form-grid form-top">
        <label>Numéro du lot<input name="batchId" type="number" min="1" placeholder="1" required>
          <small class="field-note" data-lot></small></label>
        <label>Référence du rapport<input name="reportRef" placeholder="RAP-2026-118" required></label>
        ${measureFields}
        <div class="grade-preview" aria-live="polite">
          <span>Catégorie calculée</span>
          <span data-grade>${gradeBadge(Grade.UNCLASSIFIED)}</span>
          <small class="field-note" data-grade-note>Renseignez toutes les mesures pour voir la catégorie.</small>
        </div>
        <button class="btn btn-lg" type="submit">Enregistrer l'analyse</button>
      </form>
    </section>
    <section class="card">
      <h2>Analyses enregistrées</h2>
      <p class="hint">Chaque analyse est publique : elle apparaît sur la fiche du lot et sur son étiquette QR.</p>
      <div id="done"><div class="skeleton"></div></div>
    </section>`;

  const form = container.querySelector("#analysis-form");
  const lotNote = form.querySelector("[data-lot]");
  const gradeEl = form.querySelector("[data-grade]");
  const gradeNote = form.querySelector("[data-grade-note]");

  const measures = () => MEASURES.map((m) => toFixedInt(form.elements[m.key].value, m.scale));
  const complete = () => MEASURES.every((m) => form.elements[m.key].value.trim() && form.elements[m.key].checkValidity());

  // Rappel du lot saisi, pour éviter de se tromper de numéro
  let lotTimer;
  form.elements.batchId.addEventListener("input", () => {
    clearTimeout(lotTimer);
    const id = form.elements.batchId.value;
    lotNote.textContent = "";
    if (!id) return;
    lotTimer = setTimeout(async () => {
      try {
        const b = await readBatch(sc, id);
        lotNote.textContent = `${b.batchNumber}, ${b.variety || b.productName}${b.delegation ? `, ${b.delegation}` : ""}, ${b.quantity} L`;
      } catch {
        lotNote.textContent = `Aucun lot #${id}.`;
      }
    }, 250);
  });

  // Aperçu de la catégorie : calculé par le contrat lui-même (appel en lecture, gratuit)
  let gradeTimer;
  form.addEventListener("input", (e) => {
    if (!MEASURES.some((m) => m.key === e.target.name)) return;
    clearTimeout(gradeTimer);
    if (!complete()) {
      gradeEl.innerHTML = gradeBadge(Grade.UNCLASSIFIED);
      gradeNote.textContent = "Renseignez toutes les mesures pour voir la catégorie.";
      return;
    }
    gradeTimer = setTimeout(async () => {
      const values = measures();
      const g = Number(await qc.methods.classify(values).call());
      gradeEl.innerHTML = gradeBadge(g);
      const over = MEASURES.filter((m, i) => (m.limit ? values[i] > limits[m.limit] : values[i] <= 0)).map((m) => (/^[A-ZΔ]\d|^ΔK/.test(m.label) ? m.label : m.label[0].toLowerCase() + m.label.slice(1)));
      gradeNote.textContent = over.length ? `Hors limites de la vierge extra : ${over.join(", ")}.` : GRADE_HELP[g];
    }, 200);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tx = qc.methods.recordAnalysis(form.elements.batchId.value, measures(), form.elements.reportRef.value.trim());
    if (await sendTx(tx, account, "Analyse enregistrée")) ctx.refresh();
  });

  // Historique : événements QualityAnalyzed émis par ce laboratoire
  const events = await qc.getPastEvents("QualityAnalyzed", { filter: { laboratory: account }, fromBlock: 0, toBlock: "latest" });
  const done = container.querySelector("#done");
  if (!events.length) {
    done.innerHTML = emptyState("Aucune analyse pour l'instant. Vos analyses apparaîtront ici.");
    return;
  }
  const rows = events.reverse().map((ev) => {
    const v = ev.returnValues;
    return `<tr>
      <td class="lot-cell"><strong>#${v.batchId}</strong></td>
      <td>${escapeHtml(v.reportRef)}</td>
      <td>${gradeBadge(v.grade)}</td>
      <td>${fmtDate(v.timestamp)}</td>
      <td class="actions"><div class="row-actions"><a class="btn btn-ghost" href="traceability.html?id=${v.batchId}">Fiche du lot</a></div></td>
    </tr>`;
  });
  done.innerHTML = table(["Lot", "Rapport", "Catégorie", "Date", ""], rows);
}

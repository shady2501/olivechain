// QR codes de traçabilité : étiquette imprimable par lot et partage du parcours.
/* global qrcode */
import { escapeHtml, fmtDate, openDialog, toast, IP_MONASTIR } from "./app.js";
import { registerBatchAction } from "./batch-ops.js";
import { readBatch } from "./contract.js";
import { latestAnalysis, GRADES } from "./quality.js";

/** URL publique du parcours d'un lot (même hôte que la page courante). */
export function lotUrl(id) {
  return new URL(`traceability.html?id=${id}`, window.location.href).href;
}

/** SVG du QR code pointant vers `url`. */
export function qrSvg(url) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/** HTML de l'étiquette d'un lot (affichée et imprimée). */
function labelHtml(batch) {
  const url = lotUrl(batch.id);
  return `<div class="qr-label">
      <div class="qr-code" role="img" aria-label="QR code du lot ${batch.id}">${qrSvg(url)}</div>
      <div class="qr-text">
        <p class="qr-brand"><span class="leaf" aria-hidden="true"></span>OliveChain</p>
        <p class="qr-product">${escapeHtml(batch.productName)}</p>
        <p class="qr-origin">${escapeHtml(batch.origin)}</p>
        ${batch.variety ? `<p class="qr-meta">${escapeHtml(batch.variety)}${batch.delegation ? `, oliveraies de ${escapeHtml(batch.delegation)}` : ""}</p>` : ""}
        ${batch.grade ? `<p class="qr-grade">${GRADES[batch.grade]}, certifiée par analyse de laboratoire</p>` : ""}
        ${batch.monastirIP ? `<p class="qr-ip">Indication de provenance <span class="nowrap">«&nbsp;${IP_MONASTIR}&nbsp;»</span></p>` : ""}
        <p class="qr-meta">Lot ${escapeHtml(batch.batchNumber)}${batch.productionDate ? `, trituration du ${fmtDate(batch.productionDate, false)}` : ""}</p>
        <p class="qr-cta">Scannez pour vérifier l'origine et le parcours de cette huile.</p>
      </div>
    </div>`;
}

/** Imprime uniquement l'étiquette (le reste de la page est masqué à l'impression). */
function printLabel(html) {
  const area = document.createElement("div");
  area.id = "print-label";
  area.innerHTML = html;
  document.body.appendChild(area);
  document.body.classList.add("printing-label");
  const cleanup = () => {
    area.remove();
    document.body.classList.remove("printing-label");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

/** Boîte de dialogue « Étiquette QR » d'un lot. */
export async function showLabel(batch) {
  const url = lotUrl(batch.id);
  const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  await openDialog({
    title: `Étiquette du lot #${batch.id}`,
    intro: "Imprimez cette étiquette et collez-la sur les bouteilles ou les bidons. Le QR code ouvre le parcours public du lot.",
    body: `${labelHtml(batch)}
      <label>Lien du parcours<input readonly value="${escapeHtml(url)}" data-url></label>
      ${
        local
          ? `<p class="note">Ce lien utilise <strong>${window.location.hostname}</strong> : il ne s'ouvrira que sur cet ordinateur. Pour tester avec un téléphone, ouvrez le site avec l'adresse IP de l'ordinateur (voir le guide).</p>`
          : ""
      }
      <div class="dialog-tools">
        <button type="button" class="btn btn-ghost" data-copy>Copier le lien</button>
        <button type="button" class="btn btn-ghost" data-download>Télécharger le QR (SVG)</button>
        <button type="button" class="btn" data-print>Imprimer l'étiquette</button>
      </div>`,
    confirm: "",
    cancel: "Fermer",
    onOpen: (dlg) => {
      dlg.querySelector("[data-copy]").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          // Contexte non sécurisé (http sur une IP locale) : copie via la sélection
          const input = dlg.querySelector("[data-url]");
          input.select();
          document.execCommand("copy");
        }
        toast("Lien copié", "success", 2500);
      });
      dlg.querySelector("[data-download]").addEventListener("click", () => {
        const blob = new Blob([qrSvg(url)], { type: "image/svg+xml" });
        const a = Object.assign(document.createElement("a"), {
          href: URL.createObjectURL(blob),
          download: `olivechain-lot-${batch.id}.svg`,
        });
        a.click();
        URL.revokeObjectURL(a.href);
      });
      dlg.querySelector("[data-print]").addEventListener("click", () => printLabel(labelHtml(batch)));
    },
  });
}

/** Ajoute « Étiquette QR » au menu « Plus » des lots dans l'espace acteur. */
export function enableQrActions() {
  registerBatchAction({
    key: "qr",
    label: "Étiquette QR",
    handler: async (ctx, batch) => showLabel({ ...batch, grade: await gradeOf(ctx, batch) }),
  });
}

/** Catégorie qualité d'un lot : sa dernière analyse, ou celle de son lot d'origine. */
async function gradeOf(ctx, batch) {
  if (!ctx.qualityControl) return 0;
  const lineage = [batch];
  while (lineage[lineage.length - 1].parentId) {
    lineage.push(await readBatch(ctx.supplyChain, lineage[lineage.length - 1].parentId));
  }
  const found = await latestAnalysis(ctx.qualityControl, lineage);
  return found ? found.analysis.grade : 0;
}

// Certificats qualité : catégories COI, mesures de laboratoire et affichage d'une analyse.
import { escapeHtml, fmtDate } from "./app.js";

export const GRADES = ["Non classée", "Vierge extra", "Vierge", "Lampante"];
export const GRADE_KEYS = ["none", "extra", "virgin", "lampante"];
export const Grade = { UNCLASSIFIED: 0, EXTRA_VIRGIN: 1, VIRGIN: 2, LAMPANTE: 3 };
export const GRADE_HELP = [
  "Aucune analyse de laboratoire enregistrée.",
  "Huile d'olive vierge extra : toutes les limites de la catégorie supérieure sont respectées, sans défaut au goût.",
  "Huile d'olive vierge : limites un peu plus larges que la vierge extra, léger défaut toléré.",
  "Hors des limites des huiles vierges : impropre à la consommation en l'état, destinée au raffinage.",
];

export const gradeBadge = (g) =>
  `<span class="badge grade-${GRADE_KEYS[Number(g)]}" title="${GRADE_HELP[Number(g)]}">${GRADES[Number(g)]}</span>`;

/**
 * Mesures d'une analyse. Le contrat stocke des entiers : valeur affichée × scale.
 * `limit` : nom du champ de limite correspondant dans le contrat (absent pour le fruité, qui doit être > 0).
 */
export const MEASURES = [
  { key: "acidity", label: "Acidité libre", unit: "%", scale: 100, limit: "maxAcidity", example: "0,32" },
  { key: "peroxide", label: "Indice de peroxyde", unit: "meq O₂/kg", scale: 10, limit: "maxPeroxide", example: "8,5" },
  { key: "k232", label: "K232", unit: "", scale: 1000, limit: "maxK232", example: "1,850" },
  { key: "k270", label: "K270", unit: "", scale: 1000, limit: "maxK270", example: "0,140" },
  { key: "deltaK", label: "ΔK", unit: "", scale: 1000, limit: "maxDeltaK", example: "0,000", signed: true },
  { key: "medianDefect", label: "Médiane du défaut", unit: "", scale: 10, limit: "maxMedianDefect", example: "0" },
  { key: "medianFruity", label: "Médiane du fruité", unit: "", scale: 10, example: "3,2" },
];

const decimals = (scale) => Math.round(Math.log10(scale));

/** « 0,32 » -> 32 pour l'acidité. Accepte la virgule ou le point. */
export const toFixedInt = (text, scale) => Math.round(Number(String(text).replace(",", ".")) * scale);

/** 32 -> « 0,32 » pour l'acidité. */
export const fmtMeasure = (raw, scale) =>
  (Number(raw) / scale).toLocaleString("fr-FR", { minimumFractionDigits: decimals(scale), maximumFractionDigits: decimals(scale) });

const normalize = (a) => ({
  laboratory: a.laboratory,
  grade: Number(a.grade),
  reportRef: a.reportRef,
  timestamp: Number(a.timestamp),
  measures: Object.fromEntries(MEASURES.map((m) => [m.key, Number(a.measures[m.key])])),
});

export async function readAnalyses(qualityControl, batchId) {
  return (await qualityControl.methods.getAnalyses(batchId).call()).map(normalize);
}

export async function readLimits(qualityControl, grade = Grade.EXTRA_VIRGIN) {
  const l = await qualityControl.methods.getLimits(grade).call();
  return Object.fromEntries(MEASURES.filter((m) => m.limit).map((m) => [m.limit, Number(l[m.limit])]));
}

/**
 * Dernière analyse applicable à un lot : la sienne, ou celle du lot d'origine le plus proche
 * (un lot issu d'une division contient la même huile).
 * @param lineage  [lot, parent, grand-parent, …]
 */
export async function latestAnalysis(qualityControl, lineage) {
  for (const lot of lineage) {
    const list = await readAnalyses(qualityControl, lot.id);
    if (list.length) return { analysis: list[list.length - 1], count: list.length, fromId: lot.id };
  }
  return null;
}

/** Tableau des mesures d'une analyse, comparées aux limites de la vierge extra. */
export function measuresTable(measures, limits) {
  const rows = MEASURES.map((m) => {
    const value = measures[m.key];
    const max = m.limit ? limits[m.limit] : null;
    const ok = m.limit ? value <= max : value > 0;
    const ref = m.limit ? `≤ ${fmtMeasure(max, m.scale)}` : "> 0";
    return `<tr class="${ok ? "" : "over"}">
      <th scope="row">${m.label}${m.unit ? ` <span class="muted">(${m.unit})</span>` : ""}</th>
      <td>${fmtMeasure(value, m.scale)}</td>
      <td class="muted">${ref}</td>
    </tr>`;
  });
  return `<table class="measures">
      <thead><tr><th>Mesure</th><th>Résultat</th><th>Vierge extra</th></tr></thead>
      <tbody>${rows.join("")}</tbody>
    </table>`;
}

/** Bloc « Qualité » de la fiche publique d'un lot. */
export function qualityBlock(found, limits, currentId, whoHtml) {
  if (!found) {
    return `<div class="quality">
        <p class="quality-head"><span>Qualité</span>${gradeBadge(Grade.UNCLASSIFIED)}</p>
        <p class="muted">Aucune analyse de laboratoire n'a encore été enregistrée pour ce lot.</p>
      </div>`;
  }
  const { analysis: a, fromId } = found;
  return `<div class="quality">
      <p class="quality-head"><span>Qualité</span>${gradeBadge(a.grade)}</p>
      <p class="muted">Analyse ${escapeHtml(a.reportRef || "sans référence")} du ${fmtDate(a.timestamp, false)}, par ${whoHtml}${
        fromId !== currentId ? `, réalisée sur le lot d'origine #${fromId}` : ""
      }.</p>
      <details class="measures-details">
        <summary>Voir les mesures</summary>
        ${measuresTable(a.measures, limits)}
      </details>
    </div>`;
}

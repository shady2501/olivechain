// Utilitaires partagés : libellés, formatage, notifications, erreurs.

export const ROLES = ["Aucun", "Administrateur", "Producteur", "Transporteur", "Distributeur", "Détaillant", "Laboratoire"];
export const ROLE_KEYS = ["none", "admin", "producer", "transporter", "distributor", "retailer", "laboratory"];
export const Role = { NONE: 0, ADMIN: 1, PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5, LABORATORY: 6 };

export const STATUSES = ["Créé", "En transit", "Reçu", "En vente", "Réparti"];
export const STATUS_KEYS = ["created", "transit", "received", "sale", "split"];
export const Status = { CREATED: 0, IN_TRANSIT: 1, RECEIVED: 2, AVAILABLE_FOR_SALE: 3, SPLIT: 4 };

/** Explication de chaque statut, affichée au survol des badges. */
export const STATUS_HELP = [
  "Le lot vient d'être enregistré à l'huilerie.",
  "Le lot a été envoyé. Il attend la confirmation du destinataire.",
  "Le destinataire a confirmé la réception du lot.",
  "Le lot est disponible à la vente chez le détaillant.",
  "Tout le contenu du lot a été réparti en lots plus petits.",
];

/** Rôle autorisé à recevoir un lot de la part de `role` (ordre strict). */
export function nextRole(role) {
  return { [Role.PRODUCER]: Role.TRANSPORTER, [Role.TRANSPORTER]: Role.DISTRIBUTOR, [Role.DISTRIBUTOR]: Role.RETAILER }[role] ?? Role.NONE;
}

export const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export function fmtDate(ts, withTime = true) {
  const n = Number(ts);
  if (!n) return "—";
  const d = new Date(n * 1000);
  return withTime ? d.toLocaleString("fr-FR") : d.toLocaleDateString("fr-FR");
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export const roleBadge = (r) => `<span class="badge role-${ROLE_KEYS[Number(r)]}">${ROLES[Number(r)]}</span>`;
export const statusBadge = (s) =>
  `<span class="badge status-${STATUS_KEYS[Number(s)]}" title="${STATUS_HELP[Number(s)]}">${STATUSES[Number(s)]}</span>`;

// ---------------------------------------------------------------------------
// Référentiels de la filière oléicole tunisienne
// ---------------------------------------------------------------------------

/** Principales variétés d'olivier cultivées en Tunisie (la Chemlali représente environ 80 % des plantations). */
export const VARIETIES = ["Chemlali", "Chétoui", "Oueslati", "Zalmati", "Zarrazi", "Gerboui", "Koroneiki", "Arbequina"];

/** Délégations oléicoles du Sahel, par gouvernorat. */
export const SAHEL_DELEGATIONS = {
  Sousse: ["Msaken", "Kalâa Kebira", "Kalâa Seghira", "Sidi Bou Ali", "Enfidha", "Bouficha", "Kondar", "Sidi El Hani", "Akouda", "Hammam Sousse"],
  Monastir: ["Jemmal", "Zéramdine", "Beni Hassen", "Moknine", "Ouerdanine", "Ksar Hellal", "Bembla", "Sahline", "Téboulba", "Sayada"],
  Mahdia: ["El Jem", "Ksour Essef", "Chebba", "Souassi", "Chorbane", "Sidi Alouane", "Bou Merdes", "Melloulèche", "Hebira", "Mahdia"],
};

/** Gouvernorat d'une délégation du Sahel (ou chaîne vide). */
export const governorateOf = (delegation) =>
  Object.keys(SAHEL_DELEGATIONS).find((g) => SAHEL_DELEGATIONS[g].includes(delegation)) || "";

/**
 * Campagne oléicole d'une date de trituration : elle va d'octobre à septembre.
 * Ex. 12/11/2026 -> « 2026/2027 », 15/02/2027 -> « 2026/2027 ».
 */
export function campaignOf(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  const start = d.getUTCMonth() >= 9 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${start}/${start + 1}`;
}

export const IP_MONASTIR = "Huile d'olive de Monastir";
export const ipBadge = () =>
  `<span class="badge ip" title="Indication de provenance enregistrée en 2010 : variété Chemlali, délégations autorisées du gouvernorat de Monastir">IP ${IP_MONASTIR}</span>`;

// ---------------------------------------------------------------------------
// Boîte de dialogue (remplace prompt/alert)
// ---------------------------------------------------------------------------

/**
 * Ouvre une boîte de dialogue contenant un formulaire.
 * @param opts.title    titre
 * @param opts.intro    texte d'explication sous le titre
 * @param opts.body     HTML des champs du formulaire
 * @param opts.confirm  libellé du bouton de validation (verbe d'action)
 * @param opts.danger   bouton de validation en style « danger »
 * @param opts.onOpen   callback(dialog) pour ajouter de l'interactivité
 * @returns {Promise<FormData|null>} les valeurs saisies, ou null si annulé
 */
export function openDialog({ title, intro = "", body = "", confirm = "Confirmer", danger = false, cancel = "Annuler", onOpen }) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    dlg.innerHTML = `
      <form method="dialog">
        <h2>${title}</h2>
        ${intro ? `<p class="hint">${intro}</p>` : ""}
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          ${cancel ? `<button class="btn btn-ghost" value="cancel" formnovalidate>${cancel}</button>` : ""}
          ${confirm ? `<button class="btn ${danger ? "btn-danger-solid" : ""}" value="ok">${confirm}</button>` : ""}
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector("form");
    dlg.addEventListener("close", () => {
      const ok = dlg.returnValue === "ok";
      const data = ok ? new FormData(form) : null;
      dlg.remove();
      resolve(data);
    });
    onOpen?.(dlg);
    dlg.showModal();
    dlg.querySelector("input, select, textarea")?.focus();
  });
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

function toastContainer() {
  let c = document.getElementById("toasts");
  if (!c) {
    c = document.createElement("div");
    c.id = "toasts";
    document.body.appendChild(c);
  }
  return c;
}

export function toast(message, type = "info", timeout = 6000) {
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.innerHTML = message;
  toastContainer().appendChild(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
  el.addEventListener("click", () => el.remove());
  return el;
}

/** Traduction des messages `require` des contrats. */
const REASONS_FR = {
  "Batch number already used": "ce numéro de lot est déjà utilisé.",
  "Variety required": "indiquez la variété d'olive.",
  "Monastir IP requires Chemlali variety": "l'indication de provenance de Monastir est réservée à la variété Chemlali.",
  "Delegation not eligible for Monastir IP": "cette délégation n'ouvre pas droit à l'indication de provenance de Monastir.",
  "Delegation required": "indiquez une délégation.",
  "Only an active admin": "seul un administrateur actif peut faire cette opération.",
  "Only an active producer can create batches": "seul un producteur actif peut créer un lot.",
  "Receiver role not allowed at this step": "ce destinataire n'a pas le rôle attendu à cette étape de la filière.",
  "Split exceeds batch quantity": "la quantité répartie dépasse celle du lot.",
  "A transfer is already pending": "un envoi est déjà en attente pour ce lot.",
  "Only an active laboratory": "seul un laboratoire actif peut enregistrer une analyse.",
  "Batch does not exist": "ce numéro de lot n'existe pas.",
};

/** Extrait un message lisible d'une erreur Web3/MetaMask (dont le message `require`). */
export function errMsg(e) {
  if (!e) return "Erreur inconnue";
  if (e.code === 4001 || /User denied|user rejected/i.test(e.message || "")) return "Transaction annulée dans MetaMask. Rien n'a été inscrit.";
  let raw;
  try {
    raw = JSON.stringify(e, (k, v) => (typeof v === "bigint" ? v.toString() : v));
  } catch {
    raw = "";
  }
  const all = `${raw} ${e.message || ""} ${e.cause?.message || ""} ${e.innerError?.message || ""}`;
  const m =
    all.match(/reverted with reason string '([^']+)'/) ||
    all.match(/"reason":"([^"]+)"/) ||
    all.match(/revert ([A-Z][^"\\]+?)(?:"|\\|$)/);
  if (m) {
    const reason = m[1].trim();
    return `Le contrat a refusé l'opération : ${REASONS_FR[reason] || reason}`;
  }
  if (/reverted by the EVM|out of gas/i.test(all)) return "La transaction a échoué sur la blockchain. Rien n'a été modifié.";
  return e.message || String(e);
}

/**
 * Envoie une transaction et gère les notifications.
 * Le gaz est estimé avant la signature : une opération refusée par le contrat
 * est signalée tout de suite, sans ouvrir MetaMask.
 * @param method  contract.methods.xxx(...)
 * @param from    adresse émettrice
 * @param label   résultat affiché en cas de succès (ex. « Lot envoyé »)
 */
export async function sendTx(method, from, label) {
  let pending;
  try {
    const estimate = await method.estimateGas({ from });
    pending = toast(`Confirmez la transaction dans MetaMask.`, "info", 0);
    const gas = (BigInt(estimate) * 12n) / 10n; // marge de 20 %
    const receipt = await method.send({ from, gas: gas.toString() });
    pending.remove();
    toast(
      `${escapeHtml(label)}<small>Inscrit au bloc ${receipt.blockNumber}, transaction ${shortAddr(receipt.transactionHash)}</small>`,
      "success"
    );
    return receipt;
  } catch (e) {
    pending?.remove();
    console.error(e);
    toast(escapeHtml(errMsg(e)), "error", 9000);
    return null;
  }
}

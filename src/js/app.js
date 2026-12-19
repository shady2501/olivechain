// Utilitaires partagés : libellés, formatage, notifications, erreurs.

export const ROLES = ["Aucun", "Administrateur", "Producteur", "Transporteur", "Distributeur", "Détaillant"];
export const ROLE_KEYS = ["none", "admin", "producer", "transporter", "distributor", "retailer"];
export const Role = { NONE: 0, ADMIN: 1, PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5 };

export const STATUSES = ["Créé", "En transit", "Reçu", "En vente"];
export const STATUS_KEYS = ["created", "transit", "received", "sale"];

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
export const statusBadge = (s) => `<span class="badge status-${STATUS_KEYS[Number(s)]}">${STATUSES[Number(s)]}</span>`;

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
    all.match(/revert(?:ed)?:? ([^"\\]+?)(?:"|\\|$)/) ||
    all.match(/"reason":"([^"]+)"/);
  if (m) return `Le contrat a refusé l'opération : ${m[1].trim()}`;
  return e.message || String(e);
}

/**
 * Envoie une transaction et gère les notifications.
 * @param method  contract.methods.xxx(...)
 * @param from    adresse émettrice
 * @param label   résultat affiché en cas de succès (ex. « Lot envoyé »)
 */
export async function sendTx(method, from, label) {
  const pending = toast(`Confirmez la transaction dans MetaMask.`, "info", 0);
  try {
    const receipt = await method.send({ from });
    pending.remove();
    toast(
      `${escapeHtml(label)}<small>Inscrit au bloc ${receipt.blockNumber}, transaction ${shortAddr(receipt.transactionHash)}</small>`,
      "success"
    );
    return receipt;
  } catch (e) {
    pending.remove();
    console.error(e);
    toast(escapeHtml(errMsg(e)), "error", 9000);
    return null;
  }
}

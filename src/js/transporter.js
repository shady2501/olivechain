// Tableau de bord Transporteur : livraisons en attente, acceptation/rejet, transfert au distributeur.
import { renderReceiverDashboard } from "./batch-ops.js";

export const render = (ctx, container) => renderReceiverDashboard(ctx, container, { canTransfer: true });

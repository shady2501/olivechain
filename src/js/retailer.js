// Tableau de bord Détaillant : réception des lots et mise en vente.
import { renderReceiverDashboard } from "./batch-ops.js";

export const render = (ctx, container) => renderReceiverDashboard(ctx, container, { canTransfer: false, canSell: true });

// Tableau de bord Distributeur : réception des lots, transfert au détaillant.
import { renderReceiverDashboard } from "./batch-ops.js";

export const render = (ctx, container) => renderReceiverDashboard(ctx, container, { canTransfer: true });

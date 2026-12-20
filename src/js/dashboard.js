// Point d'entrée de dashboard.html : identifie l'acteur via le contrat puis charge son module.
import { ROLES, Role, roleBadge, toast, errMsg, escapeHtml } from "./app.js";
import { hasMetaMask, connectWallet, getConnectedAccount, getChainId, watchWallet, switchToOliveChain, EXPECTED_CHAIN_ID } from "./wallet.js";
import { loadContracts, readActor } from "./contract.js";
import { enableQrActions } from "./qr.js";

enableQrActions();

const MODULES = {
  [Role.ADMIN]: "./admin.js",
  [Role.PRODUCER]: "./producer.js",
  [Role.TRANSPORTER]: "./transporter.js",
  [Role.DISTRIBUTOR]: "./distributor.js",
  [Role.RETAILER]: "./retailer.js",
  [Role.LABORATORY]: "./laboratory.js",
};

// Titre et sous-titre de la page selon le rôle
const HEADINGS = {
  [Role.ADMIN]: ["Participants", "Enregistrez les acteurs de la filière et gérez leur accès."],
  [Role.PRODUCER]: ["Mes lots", "Enregistrez vos lots d'huile et confiez-les à un transporteur."],
  [Role.TRANSPORTER]: ["Livraisons", "Confirmez les prises en charge et remettez les lots au distributeur."],
  [Role.DISTRIBUTOR]: ["Réceptions", "Réceptionnez les lots et expédiez-les aux détaillants."],
  [Role.RETAILER]: ["Arrivages", "Réceptionnez les lots et mettez-les en vente."],
  [Role.LABORATORY]: ["Analyses", "Certifiez la qualité des lots à partir de vos rapports d'analyse."],
};

// Aide « Comment faire ? » : les étapes clés de chaque rôle
const HELP = {
  [Role.ADMIN]: [
    "Demandez à chaque acteur son adresse MetaMask (elle commence par 0x).",
    "Dans <em>Nouveau participant</em>, renseignez l'adresse, le nom, l'organisation et le rôle, puis enregistrez.",
    "Désactivez un participant pour suspendre ses opérations, et réactivez-le à tout moment.",
    "Tenez à jour la liste des délégations de l'<strong>indication de provenance « Huile d'olive de Monastir »</strong>.",
  ],
  [Role.PRODUCER]: [
    "Enregistrez un lot dans <em>Nouveau lot</em> avec sa variété et la délégation des oliveraies. Le numéro doit être unique.",
    "Pour un lot Chemlali de Jemmal, Moknine ou d'une autre délégation autorisée, cochez l'<strong>indication de provenance de Monastir</strong>.",
    "Pour une mise en bouteille, ouvrez <em>Plus</em> puis <strong>Diviser le lot</strong>.",
    "Imprimez l'étiquette avec <em>Plus</em> puis <strong>Étiquette QR</strong>.",
    "Choisissez un transporteur et cliquez sur <strong>Envoyer</strong>. Le lot reste chez vous jusqu'à sa confirmation.",
  ],
  [Role.TRANSPORTER]: [
    "À l'enlèvement, vérifiez le lot puis cliquez sur <strong>Accepter le lot</strong>, ou sur <strong>Refuser</strong> avec un motif.",
    "En cas de problème pendant le trajet, ouvrez <em>Plus</em> puis <strong>Signaler un incident</strong>.",
    "À la livraison, choisissez le distributeur et cliquez sur <strong>Envoyer</strong>.",
  ],
  [Role.DISTRIBUTOR]: [
    "Acceptez ou refusez les lots livrés par le transporteur.",
    "Divisez si besoin un lot en plusieurs envois avec <em>Plus</em> puis <strong>Diviser le lot</strong>.",
    "Choisissez le détaillant et cliquez sur <strong>Envoyer</strong>.",
  ],
  [Role.RETAILER]: [
    "Acceptez le lot à la réception, après l'avoir vérifié.",
    "Cliquez sur <strong>Mettre en vente</strong> quand les bouteilles sont en rayon.",
    "Vos clients vérifient le parcours en scannant le QR code de l'étiquette.",
  ],
  [Role.LABORATORY]: [
    "Saisissez le <strong>numéro du lot</strong> inscrit sur l'échantillon : son identité s'affiche pour vérification.",
    "Reportez les résultats du rapport : acidité, peroxydes, K232, K270, ΔK et les médianes du panel de dégustation.",
    "Contrôlez la <strong>catégorie calculée</strong>, puis cliquez sur <strong>Enregistrer l'analyse</strong>. Elle devient publique sur la fiche du lot.",
  ],
};

const $ = (id) => document.getElementById(id);

/** Affiche l'aide du rôle. Ouverte à la première visite, puis selon le dernier choix. */
function renderHelp(role) {
  const panel = $("help");
  const key = `olivechain.help.${role}`;
  panel.innerHTML = `<summary>Comment faire ?</summary>
    <ol class="steps">${HELP[role].map((s) => `<li>${s}</li>`).join("")}</ol>
    <p class="more">Toutes les explications sont dans le <a href="guide.html#roles">guide d'utilisation</a>.</p>`;
  panel.open = localStorage.getItem(key) !== "closed";
  panel.addEventListener("toggle", () => localStorage.setItem(key, panel.open ? "open" : "closed"));
  panel.hidden = false;
}

function setHeading(title, subtitle = "") {
  $("page-title").textContent = title;
  $("page-subtitle").textContent = subtitle;
}

function message(title, body, action = "") {
  $("content").innerHTML = `<section class="card"><h2>${title}</h2><p class="hint">${body}</p>${action}</section>`;
}

async function main() {
  if (!hasMetaMask()) {
    $("actor-name").textContent = "Non connecté";
    message(
      "MetaMask est requis",
      "L'espace acteur signe les opérations avec MetaMask. Installez l'extension, puis rechargez la page.",
      `<a class="btn btn-ghost" href="https://metamask.io/download/" target="_blank" rel="noopener">Installer MetaMask</a> <a class="btn btn-ghost" href="guide.html#metamask">Voir le guide</a>`
    );
    return;
  }
  watchWallet();

  const account = await getConnectedAccount();
  if (!account) {
    $("actor-name").textContent = "Non connecté";
    message(
      "Connectez votre portefeuille",
      "Votre adresse permet au contrat de reconnaître votre rôle dans la filière.",
      `<button class="btn" id="connect">Connecter MetaMask</button>`
    );
    $("connect").addEventListener("click", async () => {
      try {
        await connectWallet();
        window.location.reload();
      } catch (e) {
        toast(escapeHtml(errMsg(e)), "error");
      }
    });
    return;
  }

  const chainId = await getChainId();
  $("network").textContent = chainId === EXPECTED_CHAIN_ID ? `OliveChain Local (${chainId})` : `Chain ID ${chainId}`;
  if (chainId !== EXPECTED_CHAIN_ID) {
    $("actor-name").textContent = "Mauvais réseau";
    setHeading("Changez de réseau");
    message(
      "MetaMask n'est pas sur le réseau OliveChain",
      `MetaMask est connecté au réseau ${chainId}. Les lots OliveChain se trouvent sur le réseau OliveChain Local (${EXPECTED_CHAIN_ID}). Le bouton ci-dessous l'ajoute à MetaMask si besoin, puis bascule dessus.`,
      `<button class="btn" id="switch">Basculer sur OliveChain Local</button>`
    );
    $("switch").addEventListener("click", async () => {
      try {
        await switchToOliveChain(); // la page se recharge via l'événement chainChanged
      } catch (e) {
        toast(escapeHtml(errMsg(e)), "error");
      }
    });
    return;
  }

  const contracts = await loadContracts(window.ethereum);
  const actor = await readActor(contracts.actorManagement, account);

  // Le rôle affiché vient du smart contract, pas du frontend.
  $("account").textContent = account;
  $("actor-name").textContent = actor.name || "Compte inconnu";
  $("actor-org").textContent = actor.organization;
  $("actor-role").innerHTML = roleBadge(actor.role);
  $("actor-status").innerHTML =
    actor.role === Role.NONE ? "" : actor.active ? `<span class="badge ok">Actif</span>` : `<span class="badge off">Inactif</span>`;

  if (actor.role === Role.NONE) {
    setHeading("Accès non autorisé");
    message(
      "Cette adresse n'est pas enregistrée",
      `Demandez à l'administrateur de la plateforme d'enregistrer cette adresse avec votre rôle : <code>${account}</code>`,
      `<a class="btn btn-ghost" href="traceability.html">Vérifier un lot</a>`
    );
    return;
  }
  if (!actor.active) {
    setHeading("Compte désactivé");
    message(
      "Vos opérations sont suspendues",
      `Votre compte ${ROLES[actor.role].toLowerCase()} a été désactivé par l'administrateur. Le contrat refusera vos transactions jusqu'à sa réactivation.`
    );
    return;
  }

  setHeading(...HEADINGS[actor.role]);
  renderHelp(actor.role);
  const module = await import(MODULES[actor.role]);
  const content = $("content");
  const ctx = {
    ...contracts,
    account,
    actor,
    refresh: () => module.render(ctx, content).catch(showError),
  };
  await module.render(ctx, content);
}

function showError(e) {
  console.error(e);
  $("content").innerHTML = `<section class="card error"><h2>Impossible de charger votre espace</h2><p>${escapeHtml(e.message || e)}</p></section>`;
}

main().catch(showError);

// Point d'entrée de dashboard.html : identifie l'acteur via le contrat puis charge son module.
import { ROLES, Role, roleBadge, toast, errMsg, escapeHtml } from "./app.js";
import { hasMetaMask, connectWallet, getConnectedAccount, getChainId, watchWallet, EXPECTED_CHAIN_ID } from "./wallet.js";
import { loadContracts, readActor } from "./contract.js";
import { enableQrActions } from "./qr.js";

enableQrActions();

const MODULES = {
  [Role.ADMIN]: "./admin.js",
  [Role.PRODUCER]: "./producer.js",
  [Role.TRANSPORTER]: "./transporter.js",
  [Role.DISTRIBUTOR]: "./distributor.js",
  [Role.RETAILER]: "./retailer.js",
};

// Titre et sous-titre de la page selon le rôle
const HEADINGS = {
  [Role.ADMIN]: ["Participants", "Enregistrez les acteurs de la filière et gérez leur accès."],
  [Role.PRODUCER]: ["Mes lots", "Enregistrez vos lots d'huile et confiez-les à un transporteur."],
  [Role.TRANSPORTER]: ["Livraisons", "Confirmez les prises en charge et remettez les lots au distributeur."],
  [Role.DISTRIBUTOR]: ["Réceptions", "Réceptionnez les lots et expédiez-les aux détaillants."],
  [Role.RETAILER]: ["Arrivages", "Réceptionnez les lots et mettez-les en vente."],
};

const $ = (id) => document.getElementById(id);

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
      `<a class="btn btn-ghost" href="https://metamask.io/download/" target="_blank" rel="noopener">Installer MetaMask</a>`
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
    toast(`MetaMask est sur le réseau ${chainId}. Basculez sur OliveChain Local (${EXPECTED_CHAIN_ID}).`, "warning", 0);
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
      "Demandez à l'administrateur de la plateforme d'enregistrer votre adresse avec votre rôle.",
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

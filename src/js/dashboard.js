// Point d'entrée de dashboard.html : identifie l'acteur via le contrat puis charge son module.
import { ROLES, Role, roleBadge, toast, errMsg, escapeHtml } from "./app.js";
import { hasMetaMask, connectWallet, getConnectedAccount, getChainId, watchWallet, EXPECTED_CHAIN_ID } from "./wallet.js";
import { loadContracts, readActor } from "./contract.js";

const MODULES = {
  [Role.ADMIN]: "./admin.js",
  [Role.PRODUCER]: "./producer.js",
  [Role.TRANSPORTER]: "./transporter.js",
  [Role.DISTRIBUTOR]: "./distributor.js",
  [Role.RETAILER]: "./retailer.js",
};

const $ = (id) => document.getElementById(id);

async function main() {
  const content = $("content");

  if (!hasMetaMask()) {
    content.innerHTML = `<section class="card"><p>MetaMask n'est pas installé. Installez l'extension puis rechargez la page.</p></section>`;
    return;
  }
  watchWallet();

  let account = await getConnectedAccount();
  if (!account) {
    content.innerHTML = `<section class="card center"><p>Connectez votre portefeuille pour accéder à votre espace.</p>
      <button class="btn" id="connect">Connecter MetaMask</button></section>`;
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
  $("network").textContent = `Chain ID ${chainId}`;
  if (chainId !== EXPECTED_CHAIN_ID) {
    toast(`⚠️ MetaMask est sur le Chain ID ${chainId}, attendu ${EXPECTED_CHAIN_ID} (Ganache).`, "warning", 0);
  }

  const contracts = await loadContracts(window.ethereum);
  const actor = await readActor(contracts.actorManagement, account);

  // Le rôle affiché vient du smart contract, pas du frontend.
  $("account").textContent = account;
  $("actor-name").textContent = actor.name || "—";
  $("actor-org").textContent = actor.organization || "—";
  $("actor-role").innerHTML = roleBadge(actor.role);
  $("actor-status").innerHTML = actor.role === Role.NONE
    ? "—"
    : actor.active ? `<span class="badge ok">Actif</span>` : `<span class="badge off">Inactif</span>`;

  if (actor.role === Role.NONE) {
    content.innerHTML = `<section class="card"><h2>Compte non enregistré</h2>
      <p>Cette adresse n'a aucun rôle dans le contrat. Demandez à l'administrateur de vous enregistrer.</p>
      <p class="muted">Vous pouvez toujours consulter la <a href="traceability.html">traçabilité publique</a>.</p></section>`;
    return;
  }
  if (!actor.active) {
    content.innerHTML = `<section class="card"><h2>Compte désactivé</h2>
      <p>Votre compte ${ROLES[actor.role]} est désactivé : le contrat refusera vos opérations.</p></section>`;
    return;
  }

  const module = await import(MODULES[actor.role]);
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
  $("content").innerHTML = `<section class="card error"><h2>Erreur</h2><p>${escapeHtml(e.message || e)}</p></section>`;
}

main().catch(showError);

// Connexion MetaMask : comptes, réseau, écoute des changements.

export const EXPECTED_CHAIN_ID = 1337; // Ganache (npm run chain / Ganache Desktop)

export const hasMetaMask = () => typeof window.ethereum !== "undefined";

/** Demande l'accès aux comptes (ouvre MetaMask). */
export async function connectWallet() {
  if (!hasMetaMask()) throw new Error("MetaMask n'est pas installé.");
  const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
  return accounts[0];
}

/** Compte déjà autorisé, sans ouvrir MetaMask (null sinon). */
export async function getConnectedAccount() {
  if (!hasMetaMask()) return null;
  const accounts = await window.ethereum.request({ method: "eth_accounts" });
  return accounts[0] || null;
}

export async function getChainId() {
  const hex = await window.ethereum.request({ method: "eth_chainId" });
  return parseInt(hex, 16);
}

/** Paramètres du réseau local, au format attendu par MetaMask. */
export const OLIVECHAIN_NETWORK = {
  chainId: "0x" + EXPECTED_CHAIN_ID.toString(16),
  chainName: "OliveChain Local",
  rpcUrls: ["http://127.0.0.1:7545"],
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
};

/**
 * Bascule MetaMask sur le réseau OliveChain, en l'ajoutant s'il est inconnu.
 * Évite à l'utilisateur de saisir RPC et Chain ID à la main.
 */
export async function switchToOliveChain() {
  if (!hasMetaMask()) throw new Error("MetaMask n'est pas installé.");
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: OLIVECHAIN_NETWORK.chainId }] });
  } catch (e) {
    // 4902 : réseau inconnu de MetaMask -> on l'ajoute (MetaMask bascule ensuite dessus)
    if (e.code === 4902 || e?.data?.originalError?.code === 4902) {
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [OLIVECHAIN_NETWORK] });
    } else {
      throw e;
    }
  }
}

/** Recharge la page quand le compte ou le réseau change. */
export function watchWallet() {
  if (!hasMetaMask()) return;
  window.ethereum.on("accountsChanged", () => window.location.reload());
  window.ethereum.on("chainChanged", () => window.location.reload());
}

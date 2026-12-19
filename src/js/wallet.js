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

/** Recharge la page quand le compte ou le réseau change. */
export function watchWallet() {
  if (!hasMetaMask()) return;
  window.ethereum.on("accountsChanged", () => window.location.reload());
  window.ethereum.on("chainChanged", () => window.location.reload());
}

// Enregistre les acteurs de démonstration (comptes Ganache 1 à 4, laboratoire : compte 6) et les délégations
// de l'indication de provenance « Huile d'olive de Monastir ».
// Usage : npx truffle exec scripts/seed.js --network development
const ActorManagement = artifacts.require("ActorManagement");
const SupplyChain = artifacts.require("SupplyChain");

// Délégations citées par la fiche de l'indication de provenance (IP enregistrée en 2010).
// La liste reste modifiable par l'administrateur depuis son espace.
const MONASTIR_IP_DELEGATIONS = ["Jemmal", "Zéramdine", "Beni Hassen", "Moknine", "Ouerdanine"];

const Role = { PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5, LABORATORY: 6 };

module.exports = async function (callback) {
  try {
    const accounts = await web3.eth.getAccounts();
    const am = await ActorManagement.deployed();
    const admin = accounts[0];

    const demo = [
      [accounts[1], "Ahmed", "Huilerie du Sahel", Role.PRODUCER],
      [accounts[2], "Sami", "Sahel Transport Monastir", Role.TRANSPORTER],
      [accounts[3], "Leila", "Distribution Olive Mahdia", Role.DISTRIBUTOR],
      [accounts[4], "Karim", "Épicerie Fine de Sousse", Role.RETAILER],
      [accounts[6], "Nadia", "Labo Qualité Sahel", Role.LABORATORY],
    ];

    for (const [addr, name, org, role] of demo) {
      const current = await am.getRole(addr);
      if (Number(current) !== 0) {
        console.log(`déjà enregistré : ${name} (${addr})`);
        continue;
      }
      await am.registerActor(addr, name, org, role, { from: admin });
      console.log(`enregistré : ${name} (${addr})`);
    }

    const sc = await SupplyChain.deployed();
    for (const d of MONASTIR_IP_DELEGATIONS) {
      if (await sc.monastirIPDelegation(web3.utils.keccak256(d))) continue;
      await sc.setMonastirIPDelegation(d, true, { from: admin });
      console.log(`délégation IP Monastir autorisée : ${d}`);
    }
    callback();
  } catch (err) {
    callback(err);
  }
};

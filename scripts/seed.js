// Enregistre les acteurs de démonstration (comptes Ganache 1 à 4).
// Usage : npx truffle exec scripts/seed.js --network development
const ActorManagement = artifacts.require("ActorManagement");

const Role = { PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5 };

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
    callback();
  } catch (err) {
    callback(err);
  }
};

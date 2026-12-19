const ActorManagement = artifacts.require("ActorManagement");
const SupplyChain = artifacts.require("SupplyChain");

module.exports = async function (deployer) {
  // 1. Gestion des acteurs (le déployeur devient ADMIN)
  await deployer.deploy(ActorManagement);
  const actorManagement = await ActorManagement.deployed();

  // 2. Supply chain, liée à ActorManagement
  await deployer.deploy(SupplyChain, actorManagement.address);
};

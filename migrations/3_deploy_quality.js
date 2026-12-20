const ActorManagement = artifacts.require("ActorManagement");
const SupplyChain = artifacts.require("SupplyChain");
const QualityControl = artifacts.require("QualityControl");

module.exports = async function (deployer) {
  // Certificats qualité, liés aux acteurs (rôle Laboratoire) et aux lots
  const actorManagement = await ActorManagement.deployed();
  const supplyChain = await SupplyChain.deployed();
  await deployer.deploy(QualityControl, actorManagement.address, supplyChain.address);
};

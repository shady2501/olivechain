const ActorManagement = artifacts.require("ActorManagement");
const truffleAssert = require("truffle-assertions");

const Role = { NONE: 0, ADMIN: 1, PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5, LABORATORY: 6 };

contract("ActorManagement", (accounts) => {
  const [admin, producer, transporter, stranger] = accounts;
  let am;

  beforeEach(async () => {
    am = await ActorManagement.new({ from: admin });
  });

  it("enregistre le déployeur comme ADMIN actif", async () => {
    const a = await am.getActor(admin);
    assert.equal(a.role.toNumber(), Role.ADMIN);
    assert.isTrue(a.active);
  });

  it("l'admin peut enregistrer un producteur", async () => {
    const tx = await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    truffleAssert.eventEmitted(tx, "ActorRegistered", (ev) => ev.account === producer && ev.role.toNumber() === Role.PRODUCER);
    const a = await am.getActor(producer);
    assert.equal(a.name, "Ahmed");
    assert.equal(a.organization, "Huilerie du Sahel");
    assert.equal(a.role.toNumber(), Role.PRODUCER);
    assert.isTrue(a.active);
  });

  it("l'admin peut enregistrer un transporteur", async () => {
    await am.registerActor(transporter, "Sami", "Sahel Transport Monastir", Role.TRANSPORTER, { from: admin });
    assert.equal((await am.getRole(transporter)).toNumber(), Role.TRANSPORTER);
  });

  it("un producteur ne peut pas enregistrer un autre acteur", async () => {
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    await truffleAssert.reverts(
      am.registerActor(transporter, "Sami", "Sahel Transport Monastir", Role.TRANSPORTER, { from: producer }),
      "Only admin"
    );
  });

  it("une adresse inconnue n'a aucun rôle", async () => {
    assert.equal((await am.getRole(stranger)).toNumber(), Role.NONE);
    assert.isFalse(await am.isActive(stranger));
  });

  it("refuse un doublon d'adresse, le rôle NONE et l'adresse nulle", async () => {
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    await truffleAssert.reverts(
      am.registerActor(producer, "Autre", "X", Role.RETAILER, { from: admin }),
      "Actor already registered"
    );
    await truffleAssert.reverts(am.registerActor(stranger, "X", "X", Role.NONE, { from: admin }), "Invalid role");
    await truffleAssert.reverts(
      am.registerActor("0x0000000000000000000000000000000000000000", "X", "X", Role.PRODUCER, { from: admin }),
      "Invalid address"
    );
  });

  it("désactive puis réactive un acteur", async () => {
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });

    const tx1 = await am.deactivateActor(producer, { from: admin });
    truffleAssert.eventEmitted(tx1, "ActorStatusChanged", (ev) => ev.account === producer && ev.active === false);
    assert.isFalse(await am.isActiveRole(producer, Role.PRODUCER));

    await am.activateActor(producer, { from: admin });
    assert.isTrue(await am.isActiveRole(producer, Role.PRODUCER));
  });

  it("un acteur inactif ne peut pas effectuer d'opération restreinte", async () => {
    // Un deuxième admin désactivé ne peut plus administrer
    await am.registerActor(producer, "Admin2", "Platform", Role.ADMIN, { from: admin });
    await am.deactivateActor(producer, { from: admin });
    await truffleAssert.reverts(
      am.registerActor(stranger, "X", "X", Role.RETAILER, { from: producer }),
      "Only admin"
    );
  });

  it("seul l'admin peut activer/désactiver, et pas lui-même", async () => {
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    await truffleAssert.reverts(am.deactivateActor(producer, { from: producer }), "Only admin");
    await truffleAssert.reverts(am.deactivateActor(admin, { from: admin }), "Admin cannot deactivate itself");
    await truffleAssert.reverts(am.activateActor(stranger, { from: admin }), "Actor not registered");
  });

  it("liste les acteurs enregistrés", async () => {
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    assert.equal((await am.getActorCount()).toNumber(), 2);
    assert.equal(await am.getActorAt(1), producer);
  });
});

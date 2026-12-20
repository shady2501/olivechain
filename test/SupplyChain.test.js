const ActorManagement = artifacts.require("ActorManagement");
const SupplyChain = artifacts.require("SupplyChain");
const truffleAssert = require("truffle-assertions");

const Role = { NONE: 0, ADMIN: 1, PRODUCER: 2, TRANSPORTER: 3, DISTRIBUTOR: 4, RETAILER: 5, LABORATORY: 6 };
const Status = { CREATED: 0, IN_TRANSIT: 1, RECEIVED: 2, AVAILABLE_FOR_SALE: 3, SPLIT: 4 };
const TStatus = { NONE: 0, PENDING: 1, ACCEPTED: 2, REJECTED: 3 };

contract("SupplyChain", (accounts) => {
  const [admin, producer, transporter, distributor, retailer, stranger, producer2] = accounts;
  const PROD_DATE = Math.floor(Date.UTC(2026, 10, 1) / 1000);
  let am, sc;

  // Fiche produit : [variété, délégation, indication de provenance « Huile d'olive de Monastir »]
  const DETAILS = ["Chemlali", "Msaken", false];
  const MONASTIR_IP = ["Chemlali", "Jemmal", true];

  const createBatch = (number = "OLIVE-001", from = producer, details = DETAILS) =>
    sc.createBatch("Olive Oil", number, "Sousse, Sahel, Tunisia", 500, PROD_DATE, details, { from });

  const status = async (id) => Number((await sc.getBatch(id)).status);

  beforeEach(async () => {
    am = await ActorManagement.new({ from: admin });
    sc = await SupplyChain.new(am.address, { from: admin });
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    await am.registerActor(transporter, "Sami", "Sahel Transport Monastir", Role.TRANSPORTER, { from: admin });
    await am.registerActor(distributor, "Leila", "Distribution Olive Mahdia", Role.DISTRIBUTOR, { from: admin });
    await am.registerActor(retailer, "Karim", "Épicerie Fine de Sousse", Role.RETAILER, { from: admin });
    await am.registerActor(producer2, "Mona", "Huilerie de Monastir", Role.PRODUCER, { from: admin });
  });

  describe("création de lots", () => {
    it("un producteur actif crée un lot", async () => {
      const tx = await createBatch();
      truffleAssert.eventEmitted(tx, "BatchCreated", (ev) => ev.batchId.toNumber() === 1 && ev.producer === producer);

      const b = await sc.getBatch(1);
      assert.equal(b.productName, "Olive Oil");
      assert.equal(b.batchNumber, "OLIVE-001");
      assert.equal(b.origin, "Sousse, Sahel, Tunisia");
      assert.equal(Number(b.quantity), 500);
      assert.equal(Number(b.productionDate), PROD_DATE);
      assert.equal(b.producer, producer);
      assert.equal(b.currentHolder, producer);
      assert.equal(Number(b.status), Status.CREATED);
      assert.equal((await sc.nextBatchId()).toNumber(), 2);
    });

    it("refuse un non-producteur", async () => {
      await truffleAssert.reverts(createBatch("X-1", transporter), "Only an active producer");
      await truffleAssert.reverts(createBatch("X-2", stranger), "Only an active producer");
    });

    it("refuse un producteur inactif", async () => {
      await am.deactivateActor(producer, { from: admin });
      await truffleAssert.reverts(createBatch(), "Only an active producer");
    });

    it("refuse un numéro de lot déjà utilisé et une quantité nulle", async () => {
      await createBatch();
      await truffleAssert.reverts(
        sc.createBatch("Olive Oil", "OLIVE-001", "Monastir, Sahel, Tunisia", 300, PROD_DATE, DETAILS, { from: producer2 }),
        "Batch number already used"
      );
      await sc.createBatch("Olive Oil", "OLIVE-MON-01", "Monastir, Sahel, Tunisia", 300, PROD_DATE, DETAILS, { from: producer2 });
      assert.equal((await sc.getBatch(2)).origin, "Monastir, Sahel, Tunisia");
      await truffleAssert.reverts(
        sc.createBatch("Olive Oil", "OLIVE-002", "Mahdia, Sahel, Tunisia", 0, PROD_DATE, DETAILS, { from: producer }),
        "Quantity must be positive"
      );
    });

    it("refuse un ID de lot invalide", async () => {
      await truffleAssert.reverts(sc.getBatch(0), "Batch does not exist");
      await truffleAssert.reverts(sc.getBatch(42), "Batch does not exist");
      await truffleAssert.reverts(sc.initiateTransfer(42, transporter, { from: producer }), "Batch does not exist");
    });
  });

  describe("transferts", () => {
    beforeEach(async () => {
      await createBatch();
    });

    it("chaîne complète jusqu'à la mise en vente", async () => {
      let tx = await sc.initiateTransfer(1, transporter, { from: producer });
      truffleAssert.eventEmitted(tx, "BatchTransferred", (ev) => ev.from === producer && ev.to === transporter);
      assert.equal(await status(1), Status.IN_TRANSIT);
      assert.deepEqual((await sc.getPendingFor(transporter)).map(Number), [1]);

      tx = await sc.acceptTransfer(1, { from: transporter });
      truffleAssert.eventEmitted(tx, "BatchReceived", (ev) => ev.to === transporter);
      assert.equal((await sc.getBatch(1)).currentHolder, transporter);
      assert.equal(await status(1), Status.RECEIVED);
      assert.equal((await sc.getPendingFor(transporter)).length, 0);

      await sc.initiateTransfer(1, distributor, { from: transporter });
      await sc.acceptTransfer(1, { from: distributor });
      await sc.initiateTransfer(1, retailer, { from: distributor });
      await sc.acceptTransfer(1, { from: retailer });
      assert.equal((await sc.getBatch(1)).currentHolder, retailer);

      tx = await sc.markAvailableForSale(1, { from: retailer });
      truffleAssert.eventEmitted(
        tx,
        "BatchStatusUpdated",
        (ev) => Number(ev.status) === Status.AVAILABLE_FOR_SALE
      );
      assert.equal(await status(1), Status.AVAILABLE_FOR_SALE);

      assert.deepEqual((await sc.getBatchesOf(transporter)).map(Number), [1]);
      assert.deepEqual((await sc.getBatchesHeldBy(retailer)).map(Number), [1]);
      assert.equal((await sc.getBatchesHeldBy(producer)).length, 0);

      // Un lot en vente ne peut plus être transféré
      await truffleAssert.reverts(sc.initiateTransfer(1, retailer, { from: retailer }));
    });

    it("rejet : le détenteur ne change pas et le statut est restauré", async () => {
      await sc.initiateTransfer(1, transporter, { from: producer });
      const tx = await sc.rejectTransfer(1, "Damaged packaging", { from: transporter });
      truffleAssert.eventEmitted(tx, "BatchRejected", (ev) => ev.reason === "Damaged packaging");

      const b = await sc.getBatch(1);
      assert.equal(b.currentHolder, producer);
      assert.equal(Number(b.status), Status.CREATED);
      assert.equal(Number((await sc.getTransfer(1)).status), TStatus.REJECTED);

      // Le producteur peut retenter un transfert
      await sc.initiateTransfer(1, transporter, { from: producer });
      await sc.acceptTransfer(1, { from: transporter });
      await sc.initiateTransfer(1, distributor, { from: transporter });
      await sc.rejectTransfer(1, "No space", { from: distributor });
      assert.equal(await status(1), Status.RECEIVED);
    });

    it("refuse un deuxième transfert en attente", async () => {
      await am.registerActor(stranger, "T2", "Trans2", Role.TRANSPORTER, { from: admin });
      await sc.initiateTransfer(1, transporter, { from: producer });
      await truffleAssert.reverts(
        sc.initiateTransfer(1, stranger, { from: producer }),
        "A transfer is already pending"
      );
    });

    it("ordre strict : producteur -> détaillant refusé", async () => {
      await truffleAssert.reverts(
        sc.initiateTransfer(1, retailer, { from: producer }),
        "Receiver role not allowed at this step"
      );
      await truffleAssert.reverts(
        sc.initiateTransfer(1, distributor, { from: producer }),
        "Receiver role not allowed at this step"
      );
    });

    it("seul le détenteur peut transférer", async () => {
      await truffleAssert.reverts(
        sc.initiateTransfer(1, transporter, { from: producer2 }),
        "Caller is not the current holder"
      );
    });

    it("refuse un destinataire inconnu ou inactif", async () => {
      await truffleAssert.reverts(
        sc.initiateTransfer(1, stranger, { from: producer }),
        "Receiver is not an active actor"
      );
      await am.deactivateActor(transporter, { from: admin });
      await truffleAssert.reverts(
        sc.initiateTransfer(1, transporter, { from: producer }),
        "Receiver is not an active actor"
      );
    });

    it("un acteur inactif ne peut pas transférer ni accepter", async () => {
      await sc.initiateTransfer(1, transporter, { from: producer });
      await am.deactivateActor(transporter, { from: admin });
      await truffleAssert.reverts(sc.acceptTransfer(1, { from: transporter }), "Caller is not an active actor");

      await am.deactivateActor(producer, { from: admin });
      await truffleAssert.reverts(
        sc.initiateTransfer(1, transporter, { from: producer }),
        "Caller is not an active actor"
      );
    });

    it("seul le destinataire peut accepter ou rejeter", async () => {
      await sc.initiateTransfer(1, transporter, { from: producer });
      await truffleAssert.reverts(sc.acceptTransfer(1, { from: distributor }), "Caller is not the receiver");
      await truffleAssert.reverts(sc.rejectTransfer(1, "x", { from: producer }), "Caller is not the receiver");
    });

    it("accepter sans transfert en attente est refusé", async () => {
      await truffleAssert.reverts(sc.acceptTransfer(1, { from: transporter }), "No pending transfer");
    });

    it("seul un détaillant détenteur peut mettre en vente", async () => {
      await truffleAssert.reverts(sc.markAvailableForSale(1, { from: producer }), "Only an active retailer");
      await truffleAssert.reverts(
        sc.markAvailableForSale(1, { from: retailer }),
        "Caller is not the current holder"
      );
    });
  });

  describe("incidents", () => {
    beforeEach(async () => {
      await createBatch();
      await sc.initiateTransfer(1, transporter, { from: producer });
    });

    it("le détenteur et le destinataire en attente peuvent signaler un incident", async () => {
      const tx = await sc.reportIncident(1, "Temperature too high", { from: transporter });
      truffleAssert.eventEmitted(tx, "IncidentReported", (ev) => ev.reporter === transporter);
      await sc.reportIncident(1, "Delay at loading", { from: producer });

      const list = await sc.getIncidents(1);
      assert.equal(list.length, 2);
      assert.equal(list[0].description, "Temperature too high");
      assert.equal(list[1].reporter, producer);
    });

    it("un acteur non concerné ou inconnu ne peut pas signaler", async () => {
      await truffleAssert.reverts(sc.reportIncident(1, "x", { from: retailer }), "Only holder or pending receiver");
      await truffleAssert.reverts(sc.reportIncident(1, "x", { from: stranger }), "Caller is not an active actor");
      await truffleAssert.reverts(sc.reportIncident(1, "", { from: producer }), "Description required");
    });
  });

  describe("découpage des lots", () => {
    beforeEach(async () => {
      await createBatch(); // lot #1 : 500 L chez le producteur
    });

    it("répartit une partie d'un lot en lots enfants", async () => {
      const tx = await sc.splitBatch(1, [100, 150], ["SOU-B-01", "SOU-B-02"], { from: producer });
      truffleAssert.eventEmitted(tx, "BatchSplit", (ev) => ev.batchId.toNumber() === 1 && ev.childId.toNumber() === 2);
      truffleAssert.eventEmitted(tx, "BatchSplit", (ev) => ev.childId.toNumber() === 3 && ev.quantity.toNumber() === 150);

      const parent = await sc.getBatch(1);
      assert.equal(Number(parent.quantity), 250);
      assert.equal(Number(parent.status), Status.CREATED);

      const child = await sc.getBatch(2);
      assert.equal(child.batchNumber, "SOU-B-01");
      assert.equal(Number(child.quantity), 100);
      assert.equal(Number(child.parentId), 1);
      assert.equal(child.origin, "Sousse, Sahel, Tunisia");
      assert.equal(child.producer, producer);
      assert.equal(child.currentHolder, producer);
      assert.equal(Number(child.status), Status.CREATED);

      assert.deepEqual((await sc.getChildren(1)).map(Number), [2, 3]);
      assert.equal(Number((await sc.getBatch(1)).parentId), 0);
    });

    it("un découpage total marque le parent SPLIT et le rend intransférable", async () => {
      const tx = await sc.splitBatch(1, [200, 300], ["SOU-B-01", "SOU-B-02"], { from: producer });
      truffleAssert.eventEmitted(tx, "BatchStatusUpdated", (ev) => ev.batchId.toNumber() === 1 && Number(ev.status) === Status.SPLIT);
      assert.equal(await status(1), Status.SPLIT);
      assert.equal(Number((await sc.getBatch(1)).quantity), 0);
      await truffleAssert.reverts(sc.initiateTransfer(1, transporter, { from: producer }), "Batch cannot be transferred");
      await truffleAssert.reverts(sc.splitBatch(1, [1], ["X"], { from: producer }), "Batch cannot be split");
    });

    it("les lots enfants suivent la chaîne normalement", async () => {
      await sc.splitBatch(1, [100], ["SOU-B-01"], { from: producer });
      await sc.initiateTransfer(2, transporter, { from: producer });
      await sc.acceptTransfer(2, { from: transporter });
      // le transporteur peut à son tour redécouper le lot reçu
      await sc.splitBatch(2, [40, 60], ["SOU-C-01", "SOU-C-02"], { from: transporter });
      const grandChild = await sc.getBatch(3);
      assert.equal(Number(grandChild.parentId), 2);
      assert.equal(grandChild.currentHolder, transporter);
      assert.equal(Number(grandChild.status), Status.RECEIVED);
      assert.equal(await status(2), Status.SPLIT);
      assert.deepEqual((await sc.getBatchesHeldBy(transporter)).map(Number), [3, 4]);
    });

    it("refuse un découpage non autorisé ou invalide", async () => {
      await truffleAssert.reverts(sc.splitBatch(1, [10], ["X-1"], { from: producer2 }), "Caller is not the current holder");
      await truffleAssert.reverts(sc.splitBatch(1, [10], ["X-1"], { from: stranger }), "Caller is not an active actor");
      await truffleAssert.reverts(sc.splitBatch(1, [400, 200], ["X-1", "X-2"], { from: producer }), "Split exceeds batch quantity");
      await truffleAssert.reverts(sc.splitBatch(1, [10, 0], ["X-1", "X-2"], { from: producer }), "Quantity must be positive");
      await truffleAssert.reverts(sc.splitBatch(1, [10, 20], ["X-1"], { from: producer }), "Invalid split parameters");
      await truffleAssert.reverts(sc.splitBatch(1, [], [], { from: producer }), "Invalid split parameters");
      await truffleAssert.reverts(sc.splitBatch(1, [10], ["OLIVE-001"], { from: producer }), "Batch number already used");
      await truffleAssert.reverts(sc.splitBatch(1, [10, 10], ["X-1", "X-1"], { from: producer }), "Batch number already used");
      await truffleAssert.reverts(sc.splitBatch(42, [10], ["X-1"], { from: producer }), "Batch does not exist");
    });

    it("refuse de découper un lot en transit", async () => {
      await sc.initiateTransfer(1, transporter, { from: producer });
      await truffleAssert.reverts(sc.splitBatch(1, [10], ["X-1"], { from: producer }), "Batch cannot be split");
    });

    it("limite le nombre de lots enfants par opération", async () => {
      const n = 21;
      await truffleAssert.reverts(
        sc.splitBatch(1, Array(n).fill(1), Array.from({ length: n }, (_, i) => `X-${i}`), { from: producer }),
        "Too many child batches"
      );
    });
  });

  describe("fiche produit et indication de provenance", () => {
    beforeEach(async () => {
      await sc.setMonastirIPDelegation("Jemmal", true, { from: admin });
      await sc.setMonastirIPDelegation("Moknine", true, { from: admin });
    });

    it("enregistre la variété et la délégation du lot", async () => {
      await createBatch();
      const d = await sc.getProductDetails(1);
      assert.equal(d.variety, "Chemlali");
      assert.equal(d.delegation, "Msaken");
      assert.equal(d.monastirIP, false);
    });

    it("exige une variété", async () => {
      await truffleAssert.reverts(createBatch("X-1", producer, ["", "Msaken", false]), "Variety required");
    });

    it("accorde l'indication de provenance à un lot Chemlali d'une délégation autorisée", async () => {
      await createBatch("MON-1", producer, MONASTIR_IP);
      assert.equal((await sc.getProductDetails(1)).monastirIP, true);
    });

    it("refuse l'indication de provenance hors Chemlali ou hors délégation autorisée", async () => {
      await truffleAssert.reverts(
        createBatch("MON-2", producer, ["Chétoui", "Jemmal", true]),
        "Monastir IP requires Chemlali variety"
      );
      await truffleAssert.reverts(
        createBatch("MON-3", producer, ["Chemlali", "Msaken", true]),
        "Delegation not eligible for Monastir IP"
      );
    });

    it("seul l'administrateur gère la liste des délégations", async () => {
      await truffleAssert.reverts(
        sc.setMonastirIPDelegation("Msaken", true, { from: producer }),
        "Only an active admin"
      );
      const tx = await sc.setMonastirIPDelegation("Moknine", false, { from: admin });
      truffleAssert.eventEmitted(tx, "MonastirIPDelegationUpdated", (ev) => ev.delegation === "Moknine" && !ev.allowed);
      assert.deepEqual(await sc.getMonastirIPDelegations(), ["Jemmal"]);
      await sc.setMonastirIPDelegation("Moknine", true, { from: admin });
      assert.deepEqual(await sc.getMonastirIPDelegations(), ["Jemmal", "Moknine"]);
      await truffleAssert.reverts(
        createBatch("MON-4", producer, ["Chemlali", "Moknine", true]).then(() =>
          sc.setMonastirIPDelegation("", true, { from: admin })
        ),
        "Delegation required"
      );
    });

    it("les lots enfants héritent de la fiche produit", async () => {
      await createBatch("MON-5", producer, MONASTIR_IP);
      await sc.splitBatch(1, [100], ["MON-5-B1"], { from: producer });
      const d = await sc.getProductDetails(2);
      assert.equal(d.variety, "Chemlali");
      assert.equal(d.delegation, "Jemmal");
      assert.equal(d.monastirIP, true);
    });
  });
});

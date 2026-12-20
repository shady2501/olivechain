const ActorManagement = artifacts.require("ActorManagement");
const SupplyChain = artifacts.require("SupplyChain");
const QualityControl = artifacts.require("QualityControl");
const truffleAssert = require("truffle-assertions");

const Role = { PRODUCER: 2, LABORATORY: 6 };
const Grade = { UNCLASSIFIED: 0, EXTRA_VIRGIN: 1, VIRGIN: 2, LAMPANTE: 3 };

// Mesures en entiers à virgule fixe :
// [acidité (centièmes de %), peroxydes (dixièmes de meq O2/kg), K232, K270, ΔK (millièmes),
//  médiane du défaut, médiane du fruité (dixièmes)]
const EXTRA = [32, 85, 1850, 140, 0, 0, 32]; // 0,32 % ; 8,5 ; 1,850 ; 0,140 ; 0,000 ; Md 0 ; Mf 3,2
const VIRGIN = [120, 120, 2300, 200, 0, 15, 20]; // 1,20 % ; défaut 1,5
const LAMPANTE = [250, 150, 2400, 210, 0, 40, 0]; // 2,50 % ; défaut 4,0 ; pas de fruité

contract("QualityControl", (accounts) => {
  const [admin, producer, lab, stranger] = accounts;
  const PROD_DATE = Math.floor(Date.UTC(2026, 10, 12) / 1000);
  let am, sc, qc;

  beforeEach(async () => {
    am = await ActorManagement.new({ from: admin });
    sc = await SupplyChain.new(am.address, { from: admin });
    qc = await QualityControl.new(am.address, sc.address, { from: admin });
    await am.registerActor(producer, "Ahmed", "Huilerie du Sahel", Role.PRODUCER, { from: admin });
    await am.registerActor(lab, "Nadia", "Labo Qualité Sahel", Role.LABORATORY, { from: admin });
    await sc.createBatch("Huile d'olive", "SOU-1", "Sousse, Sahel, Tunisia", 500, PROD_DATE, ["Chemlali", "Msaken", false], {
      from: producer,
    });
  });

  it("un laboratoire actif enregistre une analyse et le contrat calcule la catégorie", async () => {
    const tx = await qc.recordAnalysis(1, EXTRA, "RAP-2026-118", { from: lab });
    truffleAssert.eventEmitted(
      tx,
      "QualityAnalyzed",
      (ev) => ev.batchId.toNumber() === 1 && ev.laboratory === lab && Number(ev.grade) === Grade.EXTRA_VIRGIN
    );
    const list = await qc.getAnalyses(1);
    assert.equal(list.length, 1);
    assert.equal(list[0].laboratory, lab);
    assert.equal(list[0].reportRef, "RAP-2026-118");
    assert.equal(Number(list[0].grade), Grade.EXTRA_VIRGIN);
    assert.equal(Number(list[0].measures.acidity), 32);
  });

  it("classe selon les limites : extra vierge, vierge, lampante", async () => {
    assert.equal(Number(await qc.classify(EXTRA)), Grade.EXTRA_VIRGIN);
    assert.equal(Number(await qc.classify(VIRGIN)), Grade.VIRGIN);
    assert.equal(Number(await qc.classify(LAMPANTE)), Grade.LAMPANTE);
    // Chimie d'une extra vierge mais un défaut perçu : vierge
    assert.equal(Number(await qc.classify([32, 85, 1850, 140, 0, 10, 32])), Grade.VIRGIN);
    // Acidité limite 0,80 % incluse, 0,81 % exclue
    assert.equal(Number(await qc.classify([80, 85, 1850, 140, 0, 0, 32])), Grade.EXTRA_VIRGIN);
    assert.equal(Number(await qc.classify([81, 85, 1850, 140, 0, 0, 32])), Grade.VIRGIN);
    // Sans fruité : lampante, même avec une bonne chimie
    assert.equal(Number(await qc.classify([32, 85, 1850, 140, 0, 0, 0])), Grade.LAMPANTE);
    // ΔK négatif accepté
    assert.equal(Number(await qc.classify([32, 85, 1850, 140, -5, 0, 32])), Grade.EXTRA_VIRGIN);
  });

  it("refuse un non-laboratoire, un laboratoire inactif et un lot inexistant", async () => {
    await truffleAssert.reverts(qc.recordAnalysis(1, EXTRA, "R", { from: producer }), "Only an active laboratory");
    await truffleAssert.reverts(qc.recordAnalysis(1, EXTRA, "R", { from: stranger }), "Only an active laboratory");
    await truffleAssert.reverts(qc.recordAnalysis(9, EXTRA, "R", { from: lab }), "Batch does not exist");
    await am.deactivateActor(lab, { from: admin });
    await truffleAssert.reverts(qc.recordAnalysis(1, EXTRA, "R", { from: lab }), "Only an active laboratory");
  });

  it("conserve l'historique des analyses d'un lot", async () => {
    await qc.recordAnalysis(1, EXTRA, "RAP-1", { from: lab });
    await qc.recordAnalysis(1, VIRGIN, "RAP-2", { from: lab });
    const list = await qc.getAnalyses(1);
    assert.deepEqual(
      list.map((a) => [a.reportRef, Number(a.grade)]),
      [
        ["RAP-1", Grade.EXTRA_VIRGIN],
        ["RAP-2", Grade.VIRGIN],
      ]
    );
  });

  it("l'administrateur ajuste les limites d'une catégorie", async () => {
    const lim = await qc.getLimits(Grade.EXTRA_VIRGIN);
    assert.equal(Number(lim.maxAcidity), 80);
    assert.equal(Number(lim.maxK232), 2500);

    await truffleAssert.reverts(
      qc.setLimits(Grade.EXTRA_VIRGIN, [30, 200, 2500, 220, 10, 0], { from: lab }),
      "Only an active admin"
    );
    await truffleAssert.reverts(
      qc.setLimits(Grade.LAMPANTE, [30, 200, 2500, 220, 10, 0], { from: admin }),
      "Only extra virgin or virgin limits"
    );
    const tx = await qc.setLimits(Grade.EXTRA_VIRGIN, [30, 200, 2500, 220, 10, 0], { from: admin });
    truffleAssert.eventEmitted(tx, "LimitsUpdated", (ev) => Number(ev.grade) === Grade.EXTRA_VIRGIN);
    assert.equal(Number(await qc.classify(EXTRA)), Grade.VIRGIN); // 0,32 % > nouvelle limite de 0,30 %
  });
});

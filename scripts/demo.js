// Crée des lots de démonstration avec un parcours réaliste (à lancer après `npm run seed`).
// Usage : npm run demo
const SupplyChain = artifacts.require("SupplyChain");

const day = (iso) => Math.floor(Date.parse(iso) / 1000);

module.exports = async function (callback) {
  try {
    const [, producer, transporter, distributor, retailer] = await web3.eth.getAccounts();
    const sc = await SupplyChain.deployed();

    // Déjà exécuté sur cette blockchain ? (les numéros de lot sont uniques)
    if (await sc.batchNumberUsed(web3.utils.keccak256("SOU-2026-001"))) {
      console.log("Les lots de démonstration existent déjà : ouvrez traceability.html?id=1");
      return callback();
    }

    const nextId = async () => Number(await sc.nextBatchId());

    // details : [variété, délégation, indication de provenance « Huile d'olive de Monastir »]
    const create = async (number, origin, qty, date, details) => {
      const id = await nextId();
      await sc.createBatch("Huile d'olive extra vierge", number, origin, qty, day(date), details, { from: producer });
      console.log(`lot #${id} créé : ${number} (${details[1]}, ${details[0]})`);
      return id;
    };
    const send = (id, from, to) => sc.initiateTransfer(id, to, { from });
    const accept = (id, from) => sc.acceptTransfer(id, { from });

    // Lot 1 : parcours complet jusqu'à la vente, avec un incident pendant le transport
    const a = await create("SOU-2026-001", "Sousse, Sahel, Tunisia", 500, "2026-11-12", ["Chemlali", "Msaken", false]);
    await send(a, producer, transporter);
    await accept(a, transporter);
    await sc.reportIncident(a, "Température relevée à 31 °C dans le camion pendant 2 h", { from: transporter });
    await send(a, transporter, distributor);
    await accept(a, distributor);
    await send(a, distributor, retailer);
    await accept(a, retailer);
    await sc.markAvailableForSale(a, { from: retailer });

    // Lot 2 : indication de provenance de Monastir ; livraison d'abord refusée, puis acceptée
    const b = await create("MON-2026-014", "Monastir, Sahel, Tunisia", 320, "2026-11-20", ["Chemlali", "Jemmal", true]);
    await send(b, producer, transporter);
    await sc.rejectTransfer(b, "Bidons mal scellés", { from: transporter });
    await send(b, producer, transporter);
    await accept(b, transporter);
    await send(b, transporter, distributor);

    // Lot 3 : mis en bouteille à l'huilerie (division en deux lots), un lot enfant part en livraison
    const c = await create("MAH-2026-007", "Mahdia, Sahel, Tunisia", 750, "2026-12-02", ["Chemlali", "El Jem", false]);
    await sc.splitBatch(c, [250, 250], ["MAH-2026-007-B1", "MAH-2026-007-B2"], { from: producer });
    const child = c + 1;
    console.log(`lot #${c} divisé : lots #${child} et #${child + 1}`);
    await send(child, producer, transporter);
    await accept(child, transporter);

    console.log("Démonstration prête : ouvrez traceability.html?id=1");
    callback();
  } catch (err) {
    callback(err);
  }
};

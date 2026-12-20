# 🫒 OliveChain

**Traçabilité blockchain de l'huile d'olive du Sahel tunisien — Sousse, Monastir, Mahdia.**

OliveChain suit chaque lot d'huile d'olive, de l'huilerie jusqu'au consommateur. Chaque création,
transfert, réception et incident est validé par des smart contracts et enregistré de façon
immuable sur la blockchain. Le consommateur peut ensuite vérifier publiquement l'origine et le
parcours complet d'un lot.

```
Producteur → Transporteur → Distributeur → Détaillant → Consommateur
```

**Stack** : Solidity 0.8.20 · Truffle 5 · Ganache 7 · Web3.js 4 · MetaMask · HTML/CSS/JS (modules ES)

![Page d'accueil d'OliveChain](docs/captures/accueil.png)

---

## Fonctionnalités

- **Gestion des acteurs** : rôles (Admin, Producteur, Transporteur, Distributeur, Détaillant, Laboratoire), activation et désactivation.
- **Lots** : création avec produit, numéro de lot unique, quantité et date de trituration.
- **Fiche produit** : variété (Chemlali, Chétoui, Oueslati…), délégation des oliveraies et campagne oléicole, héritées par les lots issus d'une division.
- **Indication de provenance « Huile d'olive de Monastir »** : accordée par le contrat uniquement à un lot Chemlali issu d'une délégation autorisée. La liste des délégations est tenue par l'administrateur.
- **Transferts en deux temps** : le détenteur initie, puis le destinataire accepte ou rejette. La propriété ne change qu'après acceptation.
- **Ordre de la chaîne imposé** par le contrat : Producteur → Transporteur → Distributeur → Détaillant.
- **Division des lots** (mise en bouteille, reconditionnement) : un lot peut être réparti en lots enfants, qui héritent de son origine et de son historique.
- **Certificat qualité** : un laboratoire enregistre l'analyse d'un lot (acidité, peroxydes, K232, K270, ΔK, panel de dégustation). Le contrat calcule la catégorie selon les critères du Conseil oléicole international : vierge extra, vierge ou lampante.
- **Incidents** signalés par le détenteur ou par le destinataire d'un transfert en attente.
- **Mise en vente** par le détaillant.
- **Étiquettes QR** : chaque lot a une étiquette imprimable, dont le QR code ouvre son parcours public.
- **Traçabilité publique** : historique reconstruit à partir des événements on-chain, consultable sans compte.
- **Tableaux de bord par rôle** : le rôle est toujours lu dans le contrat, jamais décidé par le frontend.
- **Aide intégrée** : un guide d'utilisation (`guide.html`), un encadré « Comment faire ? » adapté à chaque rôle et un bouton pour ajouter le réseau à MetaMask.

## Aperçu

### Vérification publique d'un lot

Le consommateur saisit le numéro du lot ou scanne le QR code. La fiche (variété, délégation,
campagne, catégorie qualité) et le parcours sont lus directement sur la blockchain, incidents
et analyses de laboratoire compris, sans compte ni MetaMask.

![Parcours d'un lot, de l'huilerie à l'épicerie](docs/captures/tracabilite.png)

### Espace producteur

Chaque acteur voit un espace adapté au rôle enregistré dans le contrat, avec une aide
« Comment faire ? » pas à pas. L'huilerie saisit la variété et la délégation des oliveraies ;
la case de l'indication de provenance de Monastir ne s'active que si le lot y a droit.

![Espace de l'huilerie : fiche produit et lots détenus](docs/captures/producteur.png)

### Espace laboratoire

Le laboratoire reporte les résultats de son rapport. La catégorie (vierge extra, vierge ou
lampante) est calculée par le contrat dès la saisie, avec les mesures hors limites.

![Espace du laboratoire : nouvelle analyse et catégorie calculée](docs/captures/laboratoire.png)

<table>
  <tr>
    <td width="50%"><img src="docs/captures/division.png" alt="Division d'un lot pour la mise en bouteille"></td>
    <td width="50%"><img src="docs/captures/etiquette-qr.png" alt="Étiquette QR d'un lot"></td>
  </tr>
  <tr>
    <td align="center"><b>Division d'un lot</b> : mise en bouteille ou reconditionnement, avec contrôle des quantités.</td>
    <td align="center"><b>Étiquette QR</b> : variété, catégorie qualité et QR code vers le parcours public.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/captures/administration.png" alt="Gestion des participants par l'administrateur"></td>
    <td width="50%"><img src="docs/captures/guide.png" alt="Guide d'utilisation intégré"></td>
  </tr>
  <tr>
    <td align="center"><b>Administration</b> : acteurs de la filière et délégations de l'indication de provenance.</td>
    <td align="center"><b>Guide d'utilisation</b> : rôles, MetaMask, statuts et questions fréquentes.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/captures/mobile.png" alt="Vérification d'un lot sur téléphone" width="300"><br>
  <b>Sur téléphone</b> : la page ouverte par le QR code, ici un lot sous indication de provenance.
</p>

## Architecture

```
┌──────────────────────────┐      ┌──────────────┐
│ Frontend (src/)          │◄────►│   MetaMask   │  signature des transactions
│ HTML · CSS · JS · Web3.js│      └──────────────┘
└────────────┬─────────────┘
             │ ABI + adresses (src/abi/)
┌────────────▼─────────────┐      ┌──────────────────────┐
│ SupplyChain.sol          │─────►│ ActorManagement.sol  │
│ lots, transferts,        │      │ rôles, permissions   │
│ incidents, événements    │      └──────────────────────┘
└────────────┬─────────────┘
             │
      Blockchain EVM (Ganache en local, testnet ou mainnet ensuite)
```

`SupplyChain` délègue toutes les vérifications de permission à `ActorManagement`, dont il reçoit
l'adresse au déploiement. On peut ainsi faire évoluer la gestion des identités sans toucher à la
logique des lots.

## Structure du projet

```
contracts/
  ActorManagement.sol     identités, rôles, statut actif/inactif
  SupplyChain.sol         lots, transferts, incidents, traçabilité
  QualityControl.sol      analyses de laboratoire et catégorie COI calculée on-chain
  HelloBlockchain.sol     contrat minimal de vérification du pipeline de déploiement
migrations/               scripts de déploiement Truffle (ordonnés)
test/                     tests unitaires des contrats (Mocha/Chai + truffle-assertions)
scripts/
  seed.js                 enregistre les acteurs de démonstration
  demo.js                 crée des lots de démonstration avec un parcours réaliste
  sync-abi.js             copie les ABI et adresses déployées vers src/abi/
  copy-libs.js            copie web3.min.js et qrcode.js vers src/lib/
src/
  index.html              accueil et connexion du wallet
  dashboard.html          espace de l'acteur connecté
  traceability.html       vérification publique d'un lot
  guide.html              guide d'utilisation : rôles, MetaMask, statuts, questions fréquentes
  css/style.css
  js/
    app.js                utilitaires partagés : libellés, notifications, erreurs, envoi de transactions
    wallet.js             connexion MetaMask, réseau, événements de compte
    contract.js           chargement des contrats et lecture typée (BigInt → Number)
    batch-ops.js          composants réutilisables : transferts, lots détenus, incidents
    dashboard.js          routage selon le rôle lu dans le contrat
    admin.js · producer.js · transporter.js · distributor.js · retailer.js · laboratory.js
    quality.js            catégories, mesures et affichage des analyses
    traceability.js       frise reconstruite à partir des événements
docs/captures/            captures d'écran utilisées dans ce README
truffle-config.js         réseaux et compilateur (solc 0.8.20, evmVersion paris)
```

## Démarrage rapide

**Prérequis** : Node.js ≥ 18 (testé avec Node 24) et l'extension MetaMask.

```bash
npm install           # installe les dépendances et copie web3.min.js dans src/lib/
```

```bash
# Terminal 1 — blockchain locale
npm run chain

# Terminal 2
npm test              # tests des contrats
npm run migrate       # déploie les contrats et synchronise src/abi/
npm run seed          # enregistre les acteurs de démonstration
npm run demo          # facultatif : crée 3 lots avec un parcours complet
npm run serve         # http://localhost:8080
```

| Script | Rôle |
|---|---|
| `npm run chain` | Ganache sur `127.0.0.1:7545`, Chain ID 1337, Network ID 5777, 10 comptes déterministes |
| `npm run chain:lan` | Comme `chain`, mais accessible depuis le réseau local (test du QR code sur téléphone) |
| `npm run compile` | Compile les contrats |
| `npm test` | Lance les tests (nécessite `npm run chain`) |
| `npm run migrate` | Redéploie les contrats et met à jour `src/abi/` |
| `npm run seed` | Enregistre les acteurs de démonstration |
| `npm run demo` | Crée des lots de démonstration (Sousse, Monastir, Mahdia) avec transferts, refus, incident et division |
| `npm run serve` | Sert le frontend sur le port 8080 |

> La blockchain Ganache est en mémoire. Après un redémarrage de `npm run chain`, relancez
> `npm run migrate` puis `npm run seed`. Dans MetaMask, faites aussi
> *Paramètres → Avancé → Effacer les données d'activité*.

## Configuration de MetaMask

1. Ajoutez le réseau en un clic avec le bouton **Ajouter le réseau à MetaMask** de la page Guide, ou à la main : nom `OliveChain Local`, RPC `http://127.0.0.1:7545`, Chain ID `1337`, symbole `ETH`. Si MetaMask est sur un autre réseau, l'espace acteur propose aussi de basculer automatiquement.
2. Importez les comptes avec les clés privées affichées au lancement de `npm run chain`.

| Compte | Rôle de démonstration |
|---|---|
| 0 | Administrateur (déployeur des contrats) |
| 1 | Producteur — Huilerie du Sahel (Sousse) |
| 2 | Transporteur — Sahel Transport Monastir |
| 3 | Distributeur — Distribution Olive Mahdia |
| 4 | Détaillant — Épicerie Fine de Sousse |
| 5 | Compte sans rôle (tests de sécurité) |
| 6 | Laboratoire — Labo Qualité Sahel |

⚠️ Ces clés de développement sont publiques. Ne les utilisez jamais avec de vrais fonds.

## Tester le QR code sur un téléphone

Le QR code pointe vers l'adresse utilisée pour ouvrir le site. `localhost` ne fonctionne donc que sur l'ordinateur lui-même.

1. Lancez `npm run chain:lan` au lieu de `npm run chain`, puis `npm run serve`.
2. Trouvez l'adresse IP locale de l'ordinateur (`ipconfig` sous Windows, par exemple `192.168.1.20`).
3. Ouvrez le site avec cette adresse : `http://192.168.1.20:8080`. Les QR codes générés pointeront alors vers elle.
4. Scannez l'étiquette avec un téléphone connecté au même Wi-Fi. La page de traçabilité lit la blockchain directement, sans MetaMask.

> `chain:lan` expose la blockchain de développement au réseau local. À n'utiliser que sur un réseau de confiance.

## Règles métier

| Règle | Contrat |
|---|---|
| Seul un admin actif enregistre, active ou désactive des acteurs. Une adresse ne peut être enregistrée qu'une fois | `ActorManagement` |
| Un acteur inactif ne peut effectuer aucune opération | les deux |
| Seul un producteur actif crée un lot. Numéro de lot unique, quantité > 0, variété obligatoire | `SupplyChain` |
| Seul un laboratoire actif enregistre une analyse, sur un lot existant. La catégorie est calculée par le contrat ; un lot issu d'une division reprend l'analyse de son lot d'origine | `QualityControl` |
| Limites des catégories réglables par l'admin (défaut vierge extra : acidité ≤ 0,80 %, peroxydes ≤ 20, K232 ≤ 2,50, K270 ≤ 0,22, ΔK ≤ 0,01, défaut nul, fruité > 0) | `QualityControl` |
| L'indication de provenance « Huile d'olive de Monastir » exige la variété Chemlali et une délégation autorisée par l'admin | `SupplyChain` |
| Ordre imposé : Producteur → Transporteur → Distributeur → Détaillant | `SupplyChain` |
| Un seul transfert en attente par lot. Le détenteur change uniquement à l'acceptation | `SupplyChain` |
| Un rejet conserve le détenteur et restaure le statut précédent | `SupplyChain` |
| Seul le détaillant qui détient le lot peut le mettre en vente. Le lot n'est ensuite plus transférable | `SupplyChain` |
| Le détenteur peut diviser un lot créé ou reçu en 20 lots enfants au plus. La somme des quantités ne dépasse pas celle du lot. Un lot entièrement réparti passe au statut `SPLIT` | `SupplyChain` |

**Statuts d'un lot** : `CREATED` → `IN_TRANSIT` → `RECEIVED` → … → `AVAILABLE_FOR_SALE`, ou `SPLIT` quand le lot est entièrement réparti

**Événements** (tous indexés par `batchId`) : `BatchCreated`, `BatchTransferred`, `BatchReceived`,
`BatchRejected`, `IncidentReported`, `BatchStatusUpdated`, `BatchSplit`, plus `MonastirIPDelegationUpdated`, et `QualityAnalyzed`, `LimitsUpdated` pour `QualityControl`.

**Données de référence** : les variétés et délégations du Sahel, la campagne oléicole (octobre à septembre)
et l'indication de provenance de Monastir (enregistrée en 2010, variété Chemlali, délégations de Jemmal,
Zéramdine, Beni Hassen, Moknine et Ouerdanine) proviennent de sources publiques sur la filière tunisienne.

## Parcours de démonstration

1. **Admin** : enregistrer les acteurs et les délégations de l'indication de provenance (ou `npm run seed`).
2. **Producteur** : créer le lot `MON-2026-031`, variété Chemlali, délégation Jemmal, avec l'indication de provenance de Monastir, puis le transférer au transporteur.
3. **Laboratoire** : enregistrer l'analyse du lot ; la catégorie est calculée par le contrat.
4. **Transporteur** : accepter le lot, puis le transférer au distributeur.
5. **Distributeur** : accepter, éventuellement diviser le lot, puis transférer au détaillant.
6. **Détaillant** : accepter, puis mettre en vente.
7. **Consommateur** : scanner l'étiquette QR ou rechercher le numéro sur `traceability.html` pour voir la fiche, la qualité et le parcours complet.
8. **Sécurité** : un compte sans rôle, un transfert hors de l'ordre de la chaîne ou une indication de provenance non justifiée est refusé par le contrat.

`npm run demo` prépare directement trois lots (Sousse, Monastir, Mahdia) avec leurs parcours et leurs analyses.

## Étendre le projet

- **Ajouter un rôle** (exemple : laboratoire d'analyse) :
  1. ajouter la valeur à l'`enum Role` d'`ActorManagement` (en fin d'enum, pour garder les valeurs existantes) ;
  2. adapter `_nextRole` dans `SupplyChain` ;
  3. compléter `ROLES` et `nextRole` dans `src/js/app.js` ;
  4. créer `src/js/<role>.js` et le référencer dans `src/js/dashboard.js`.
- **Ajouter une donnée de lot** : étendre `struct Batch` et `createBatch`, puis `readBatch` dans `src/js/contract.js`.
- **Nouveau réseau** : ajouter une entrée dans `truffle-config.js`. Le frontend choisit automatiquement l'adresse selon le Network ID.

## Évolutions prévues

- Déploiement sur un testnet public (Sepolia) avec un fournisseur RPC.
- Écran d'administration des limites qualité (la fonction `setLimits` existe déjà dans le contrat).
- Rapports d'analyse et certificats stockés sur IPFS et référencés on-chain.
- Contrôle d'accès multi-admin (OpenZeppelin `AccessControl`).
- Indexation des événements (The Graph) pour des recherches rapides à grande échelle.
- Migration de l'outillage vers Hardhat ou Foundry.

## Contribuer

Workflow par branches, Conventional Commits et règles de développement : voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE) © shady2501

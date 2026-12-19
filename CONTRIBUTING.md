# Contribuer à OliveChain

## Workflow Git

1. Partir de `main` à jour : `git checkout main && git pull`.
2. Créer une branche par fonctionnalité ou correctif :
   - `feat/<sujet>` : nouvelle fonctionnalité (ex. `feat/qr-code-lot`)
   - `fix/<sujet>` : correction de bug
   - `docs/<sujet>`, `test/<sujet>`, `chore/<sujet>`
3. Faire des commits petits et ciblés (voir la convention ci-dessous).
4. Avant d'ouvrir une Pull Request : `npm run chain` dans un terminal, puis `npm test` dans un autre. Tous les tests doivent passer.
5. Ouvrir une Pull Request vers `main`, avec une description de ce qui change et de la façon de le tester.

## Convention de commits

Format [Conventional Commits](https://www.conventionalcommits.org/fr/) :

```
<type>(<portée>): <description courte à l'impératif>
```

| Type | Usage |
|---|---|
| `feat` | nouvelle fonctionnalité |
| `fix` | correction de bug |
| `test` | ajout ou modification de tests |
| `docs` | documentation |
| `refactor` | restructuration sans changement de comportement |
| `chore` | configuration, dépendances, outillage |

Portées courantes : `contracts`, `frontend`, `scripts`, `config`.

Exemples :

```
feat(contracts): ajouter le rôle LABORATORY
fix(frontend): corriger l'affichage des dates de production
test(contracts): couvrir le rejet d'un transfert par un acteur inactif
```

## Règles pour les smart contracts

- Toute règle métier est vérifiée **dans le contrat**. Le frontend ne fait qu'afficher ou masquer des actions.
- Chaque nouvelle fonction d'écriture doit avoir des tests : cas nominal et cas refusés (`truffle-assertions`).
- Chaque opération importante émet un événement indexé par `batchId`, utilisé par la page de traçabilité.
- Les nouvelles valeurs d'`enum` s'ajoutent **à la fin**, pour ne pas décaler les valeurs existantes.
- Les messages d'erreur `require` sont courts et en anglais. Le frontend les affiche tels quels.

## Règles pour le frontend

- Modules ES natifs, sans bundler. Le code partagé va dans `src/js/app.js`, `contract.js` ou `batch-ops.js`.
- Un module par rôle (`src/js/<role>.js`), qui exporte `render(ctx, container)`.
- Les ABI ne sont jamais commitées : elles sont générées par `npm run migrate` dans `src/abi/`.

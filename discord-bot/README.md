# ZodiBot

Bot Discord en Node.js basé sur `discord.js` v14. Le code est versionné sur GitHub et exécuté par l’hébergeur configuré pour le bot.

## Démarrage

1. Installer les dépendances du dépôt avec `npm ci`.
2. Définir `DISCORD_TOKEN` dans les variables d’environnement de l’hébergeur.
3. Démarrer le bot avec `npm start`.

Le code lit le token depuis `process.env.DISCORD_TOKEN`. Aucun token ne doit être ajouté au dépôt ni aux fichiers de test.

## Commandes

- `npm start` : démarre le bot avec `node index.js`.
- `npm test` : lance les tests automatisés Node.js.
- `npm run stop` : exécute l’utilitaire d’arrêt local du projet.

## Tests

Les tests contrôlent la présence du point d’entrée, la commande de démarrage, la syntaxe JavaScript, l’usage du token via l’environnement et l’absence de dépendances runtime Electron/dotenv. Ils ne lancent pas le bot connecté à Discord et ne modifient pas les données d’exécution.

Lancer les tests avec `npm test`.

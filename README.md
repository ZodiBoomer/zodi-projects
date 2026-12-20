# Zodi Projects

Dépôt GitHub contenant le code source de ZodiBot et des projets associés. Chaque projet est déployé sur l’hébergeur configuré pour lui ; GitHub sert de source de code.

## ZodiBot

Le code canonique du bot Discord se trouve dans [discord-bot](./discord-bot/README.md).

- Installation : `npm ci`
- Démarrage : `npm start`
- Tests automatisés : `npm test`

Le bot nécessite la variable d’environnement `DISCORD_TOKEN` fournie par l’hébergeur. Ne jamais placer le token dans GitHub, le code, la documentation ou les tests.

## Autres projets

- https://github.com/ZodiBoomer/zodi-ai — moteur central et API.
- https://github.com/ZodiBoomer/zodi-ai-android — application Android.
- https://github.com/ZodiBoomer/zodi-linux — environnement Linux.
- https://github.com/ZodiBoomer/zodi-tools — utilitaires partagés.

## Sécurité

Ne jamais committer de token, fichier `.env`, données d’exécution ou journaux. Si un secret a été publié, le révoquer et en générer un nouveau.

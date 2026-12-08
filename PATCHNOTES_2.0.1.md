# Creatorz 2.0.1 — Mapz

Salut ! Voici ce qui change, sans le jargon.

## Nouvelle Feature

- **Mapz** : un nouvel onglet pour générer des maps Roblox complètes. Tu choisis un preset (arène type Blade Ball, île, canyon, montagnes enneigées, volcan), une seed, la taille, les collines, l'eau, les rochers et les arbres. L'aperçu est direct, et un bouton construit tout dans Studio : terrain, eau, matériaux, décor, lumière et atmosphère.
- **Précision des assets** : un réglage Draft / Standard / High / Ultra. High est le défaut. Plus tu montes, plus l'IA fait de passes de détail, de rendus rapprochés et de vérifications.
- **Assets détaillés par défaut** : l'agent doit maintenant ajouter les formes secondaires, les trims, les coutures, les petits éléments fonctionnels (charnières, sangles, boutons, grilles) et casser les matériaux avant de dire qu'un asset est fini. Un simple blockout n'est plus accepté.
- **Bridge Google Antigravity** : il est branché sur le vrai fichier de config, `~/.gemini/config/mcp_config.json`.
- **Installeur offline** : si le MSI est livré à côté de l'installeur, il l'utilise directement, sans Internet. Sinon il le télécharge depuis GitHub.
- **Version 2.0.1** partout : app, plugin, installeur.

## Fix Bug

- Le contrôle de version et l'auto-updater comparent maintenant la bonne version.
- Le Setup détecte un MSI déjà présent et évite un téléchargement inutile.
- Les mentions `@mapz` routent bien vers le générateur de terrain et les outils Studio.

## Améliorations

- Le boot screen montre les vraies étapes du démarrage.
- Les logos providers sont plus propres (anneau, reflet, plaque claire).
- Trois thèmes signature : Vice City '26, Strawberry Kitty, Webhead, avec fond 4K et typo dédiée.
- Codz (Luau) et Designz (UI) sont maintenant dans la sidebar.
- Les bridges passent à 13 clients (Antigravity inclus).
- L'installeur custom remplace MSI/NSIS : même interface que l'app, choix du dossier, raccourcis bureau et menu Démarrer, barre de progression réelle.

## Pas encore là

- **Plusieurs modèles dans un seul projet** : ce n'est pas dans 2.0.1. Le project model et l'importeur ne gèrent encore qu'un modèle par projet. C'est la prochaine grosse étape.
- **Freebuff API** : Freebuff reste un bridge MCP. Son API privée n'est pas intégrée.
- **Quotas par client** : on affiche les quotas Creatorz, pas des chiffres inventés pour chaque app.

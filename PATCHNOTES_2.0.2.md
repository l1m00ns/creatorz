# Creatorz 2.0.2 — Surfaces, vidéo et animations exactes

Salut ! Voici ce qui change, sans le jargon.

## Nouvelle Feature

- **Mode Normal refondu** : éclairage studio (environnement PBR, ombres douces, ACES), chanfreins automatiques sur les boîtes, formes plus lisses, arêtes nettes sur les meshes custom et rendus IA bien plus lisibles. Les matériaux ont aussi un vrai relief.
- **Textures procédurales complètes** : `create_texture` génère une texture couleur et sa normal map (bois, métal brossé, pierre, brique, marbre, tissu, cuir, peau, écailles, rouille, camouflage, béton, herbe, sable, neige, lave, eau, néon, circuits, nuages, gradients, ou un empilement de motifs custom). `apply_texture` la place sur les shapes avec un contrôle des répétitions UV. L'IA peut donc créer une vraie surface, pas juste une couleur.
- **Visualz — presets** : dix effects de départ déjà réglés (slash, impact, explosion, soin, portail, feu, pluie, aura, muzzle, shockwave) que l'IA personnalise ensuite ; utile pour partir vite sans livrer un effet générique.
- **Export vidéo** : l'export a maintenant deux onglets, **Model** et **Video**. Video choisit le format (16:9 720p/1080p, carré 1080, vertical 1080×1920), le fps et la durée par animation, puis enregistre tout seul la présentation : carte de titre, animations avec effets, carte de fin.
- **Animations exactes** : quand tu demandes à l'IA d'importer une animation Creatorz dans Roblox, elle envoie les vraies KeyframeSequences (poses, timings, easing, markers) et les branche à l'Animator. Elle ne recrée plus le mouvement à la main.
- **Images de référence** : tu peux joindre des screenshots ou des maquettes dans le composer. L'agent les ouvre et clone la mise en page, les espacements, la typo et les couleurs au lieu d'approximer.
- **Skills Normal, PBR et Visualz renforcés** : textures, chanfreins, lumière, erreurs VFX à corriger, presets et export vidéo documentés.
- **Skills UI et Luau renforcés** : un nouveau parcours « une idée → jeu complet » (systems, data, remotes, UI, contenu, tests) et un guide de clonage d'interface à partir d'une image.
- **Précision des assets** : un réglage Draft / Standard / High / Ultra. High est le défaut. Plus tu montes, plus l'IA fait de passes de détail, de rendus rapprochés et de vérifications.
- **Assets détaillés par défaut** : l'agent doit maintenant ajouter les formes secondaires, les trims, les coutures, les petits éléments fonctionnels (charnières, sangles, boutons, grilles) et casser les matériaux avant de dire qu'un asset est fini. Un simple blockout n'est plus accepté.
- **Bridge Google Antigravity** : il est branché sur le vrai fichier de config, `~/.gemini/config/mcp_config.json`.
- **Installeur offline** : si le MSI est livré à côté de l'installeur, il l'utilise directement, sans Internet. Sinon il le télécharge depuis GitHub.
- **Version 2.0.2** partout : app, plugin, installeur et setup officiel.

## Fix Bug

- Le contrôle de version et l'auto-updater comparent maintenant la bonne version.
- Le Setup détecte un MSI déjà présent et évite un téléchargement inutile.
- L'enregistreur vidéo attend que MediaRecorder soit réellement démarré avant de peindre les frames : fini les WebM vides sur les présentations courtes ou en haute résolution. L'estimation tient compte des cartes titre et fin.
- Les répétitions UV des textures sont bornées entre 0,01 et 64, côté `create_texture` comme côté `apply_texture`.

## Améliorations

- Le boot screen montre les vraies étapes du démarrage.
- Les logos providers sont plus propres (anneau, reflet, plaque claire).
- Trois thèmes signature : Vice City '26, Strawberry Kitty, Webhead, avec fond 4K et typo dédiée.
- Codz (Luau) et Designz (UI) sont maintenant dans la sidebar.
- Les bridges passent à 13 clients (Antigravity inclus).
- L'installeur custom remplace MSI/NSIS : même interface que l'app, choix du dossier, raccourcis bureau et menu Démarrer, barre de progression réelle.

## Pas encore là

- **Plusieurs modèles dans un seul projet** : ce n'est pas dans 2.0.2. Le project model et l'importeur ne gèrent encore qu'un modèle par projet. C'est la prochaine grosse étape.
- **Freebuff API** : Freebuff reste un bridge MCP. Son API privée n'est pas intégrée.
- **Quotas par client** : on affiche les quotas Creatorz, pas des chiffres inventés pour chaque app.

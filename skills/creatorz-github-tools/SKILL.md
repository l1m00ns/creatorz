---
name: creatorz-github-tools
description: Download and use GitHub tools/releases inside Creatorz — find a release, pick the right asset for the OS/arch, download it with github_download_asset, verify size/name, and integrate it (skill pack import, vault, local tool run). Use whenever the user asks to download a tool from GitHub, use a release binary, import something from a repo, or fetch an asset. Pairs with creatorz-web-research (finding the right repo/release) and creatorz-borrow (reusing local assets first).
---

# Outils GitHub : télécharger et utiliser

Creatorz a déjà les briques : **ne jamais inventer un téléchargement maison** (curl/powershell/script)
alors qu'un outil intégré existe.

## Les briques intégrées

| Besoin | Outil / commande |
|---|---|
| Dernière release d'un repo public | `githubLatestRelease(owner, repo)` (IPC `github_latest_release`, sans token) → tag, assets (`name`, `browser_download_url`, `size`), prerelease |
| Télécharger un asset de release | `githubDownloadAsset(url, fileName)` (IPC `github_download_asset`) → streaming vers `<appData>/updates/<fileName>`, progression sur l'événement `creatorz:update-download`, retourne le chemin absolu |
| Pack de skills depuis un zip téléchargé | `skills_import_pack { zip_path }` |
| Vault complet | `vault_status { action: "download" }` (reprise automatique) |
| Installer un setup téléchargé | `githubInstallDownloaded(path)` (quitte l'app pour laisser l'installeur remplacer le binaire) |
| Repo de l'utilisateur connecté | GitHub device flow (`github_user`, `github_repos`, `github_push_files`) — token jamais affiché |

## Choisir le bon asset (la partie qui casse tout)

1. Lister les assets de la release. **Ne jamais prendre le premier.**
2. Filtrer par OS/architecture de la machine : Windows x64 → `.msi` ou `-setup.exe` ; jamais un `.zip`
   quand un installeur existe pour Creatorz lui-même (règle auto-update : MSI exact
   `Creatorz_<version>_x64_en-US.msi` → tout MSI Creatorz → NSIS exact `-setup.exe` → tout setup).
3. Pour un **outil tiers** : prendre l'artefact adapté (`win64`, `x64`, `.exe`/`.zip` selon le repo),
   vérifier que `size` > 0 et que le nom correspond à la plateforme. En cas de doute, demander.
4. Prerelease : ne l'utiliser que si l'utilisateur le demande explicitement.

## Télécharger

```ts
// 1) Trouver la release (public, sans token)
const rel = await ipc.githubLatestRelease(owner, repo); // { tag, assets: [{name, browserDownloadUrl, size}] }

// 2) Choisir l'asset exact
const asset = rel.assets.find(a => a.name.endsWith(".msi")) ?? rel.assets.find(a => a.name.endsWith("-setup.exe"));

// 3) Télécharger (streaming + progression dans l'UI)
const path = await ipc.githubDownloadAsset(asset.browserDownloadUrl, asset.name);
// → <appData>/updates/<asset.name> ; un téléchargement interrompu laisse un partiel que la tentative suivante écrase.
```

Règles :
- **`fileName` est assaini côté Rust** (alphanumériques + `._-`), aucun chemin ne sort de `updates/`.
- Un asset de plusieurs centaines de Mo se télécharge en arrière-plan avec progression ; ne pas
  bloquer l'agent dessus sans rendre la main (le job bridge a ses propres timeouts longs).
- Ne jamais exécuter/installer un binaire téléchargé sans que l'utilisateur ait vu **nom + taille + repo**.
- Vérifier la taille finale ≈ `asset.size` avant de déclarer le succès.

## Utiliser l'outil téléchargé

- **C'est un zip de skills** → `skills_import_pack { zip_path: <path retourné> }` puis `skills_list_custom` / `skills_read`.
- **C'est un setup Creatorz** → `githubInstallDownloaded(path)` (l'app se ferme, l'installeur prend le relais).
- **C'est un outil tiers** (CLI, binaire) → le laisser dans `updates/`, indiquer le chemin complet à
  l'utilisateur ; l'agent ne l'exécute pas lui-même sauf demande explicite (pas de shell arbitraire).
- **Mise à jour de Creatorz** → passer par l'auto-update intégré (Settings → GitHub & updates),
  qui fait déjà : dernière release publique → asset exact → téléchargement → `githubInstallDownloaded`.

## Sécurité

- Repo public : aucun token nécessaire. Repo privé : utiliser le token GitHub connecté de
  l'utilisateur (device flow), jamais un token collé dans le chat ou dans un script.
- Ne télécharger que depuis `github.com/<owner>/<repo>/releases/...` — vérifier l'URL avant l'appel.
- Un `.zip` tiers est extrait avec garde anti zip-slip côté Rust (`extract_zip`) ; les entrées
  hors destination sont ignorées, jamais écrites.
- Ne jamais lancer un installeur tiers téléchargé sans confirmation explicite de l'utilisateur.

## Checklist

- [ ] Release lue via l'outil intégré, asset choisi par OS/arch + extension (pas « le premier »).
- [ ] Nom + taille + repo montrés à l'utilisateur avant téléchargement d'un binaire.
- [ ] Téléchargement via `githubDownloadAsset`, taille finale vérifiée.
- [ ] Intégration selon le type : pack → `skills_import_pack`, setup Creatorz → `githubInstallDownloaded`, outil tiers → chemin communiqué, pas d'exécution surprise.

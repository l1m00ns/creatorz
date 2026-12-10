# Creatorz 3.0.3 — Clean installer, real auto-update

The custom setup app is gone completely. Releases are the standard Tauri MSI and NSIS setup
attached to a GitHub release, and the built-in updater now points at `l1m00ns/creatorz` by
default, downloads the asset for the newest release and runs it.

## Breaking

- **Freebuff removed.** Freebuff support is deleted entirely (backend login/session, the
  first-class agent and picker entries, the MCP bridge, and the catalog provider). Installs
  configured on Freebuff fall back to the default agent; the stored connection is purged on load.

- **Custom installer removed.** The standalone `installer/` app (folder, `npm run installer`
  scripts, gitignore leftovers) is deleted. Nothing in the app, the build or the docs references
  it any more. Installers are the `.msi` and the `-setup.exe` Tauri produces, published as
  release assets.

## New

- **Auto-update from GitHub Releases.** The release repository defaults to `l1m00ns/creatorz`;
  installs still configured on the old `l1m00ns/creatorz-update` placeholder migrate
  automatically on load. The updater queries the latest published release, picks
  `Creatorz_<version>_x64_en-US.msi` for that exact tag (falling back to any Creatorz MSI,
  then the NSIS `-setup.exe`), shows the release notes, downloads with live progress and
  launches the installer. `checkOnStart` and the six-hour throttle are unchanged.
- **Picturz Studio** (carried over) — the visual editor alongside the code tab.
- **Borrow between your models** (carried over) — `borrow_list` / `borrow_from_project`.

## Improved / fixed

- The update banner renders the release body as Markdown and names the exact asset it will
  install before you click.
- Asset matching never falls back to a zip or an unrelated binary: no matching asset means a
  clean "no installer in this release" message with a link to the release page.
- Version strings unified on 3.0.3 across the app, Cargo, Tauri config, boot screen and agent
  status output.

/**
 * Source dictionary (English). Every UI string that must follow the chosen language lives here
 * under a stable dotted key; `src/i18n/strings/<code>.ts` files translate the same keys.
 * `scripts/audit-i18n.mjs` verifies that every language covers every key.
 */
export const EN_STRINGS = {
  "nav.home": "Home",
  "nav.library": "Library",
  "nav.myStuff": "My Stuff",
  "nav.roblox": "Roblox Studio",
  "nav.settings": "Settings",
  "nav.github": "GitHub",
  "nav.onboarding": "Getting started",
  "nav.chatSearch": "Search chats",
  "nav.closeSearch": "Close search",
  "nav.deleteChat": "Delete chat",
  "nav.waiting": "Waiting for your answers",

  "studio.modelz": "Modelz",
  "studio.animatorz": "Animatorz",
  "studio.soundz": "Soundz",
  "studio.visualz": "Visualz",
  "studio.picturz": "Picturz",
  "studio.designz": "Designz",
  "studio.codz": "Codz",

  "settings.title": "Settings",
  "settings.subtitle": "Every change applies immediately — nothing restarts.",
  "settings.language": "Language",
  "settings.languageHint": "Interface language and the language the agent replies in. Applies instantly, no restart.",
  "settings.languageSearch": "search {count} languages",
  "settings.noLanguageMatch": "No language matches “{q}”.",

  "theme.title": "Theme & appearance",
  "theme.typography": "Theme typography",
  "theme.typographyHint": "Display faces for headings and the boot screen. Body copy stays Geist for legibility.",
  "theme.cornerRadius": "Corner radius",
  "theme.fontSize": "Font size",

  "boot.loadingSettings": "Loading your settings",
  "boot.startingBridge": "Starting the MCP bridge",
  "boot.openingLibrary": "Opening your library",
  "boot.restoringTabs": "Restoring your tabs",
  "boot.starting": "Starting",
  "boot.ready": "Ready",

  "updates.repo": "Release repository",
  "updates.checkOnStart": "Check for updates on start",
  "updates.install": "Install update",
  "updates.installing": "Installing…",
  "updates.downloading": "Downloading {percent}%",
} as const;

export type StringKey = keyof typeof EN_STRINGS;
export type StringTable = Record<StringKey, string>;

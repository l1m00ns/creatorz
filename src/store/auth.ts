import { create } from "zustand";
import { ipc } from "../lib/ipc";
import { logger } from "../lib/logger";

/**
 * The signed-in user. The session is kept on disk (webview localStorage) so the app reopens
 * signed in; signing out revokes the token with Discord and clears it locally.
 *
 * Discord is an identity and entitlement layer here, not a requirement: the app stays fully
 * usable without an account, which is why "Continue without an account" exists on the screen.
 */

export interface Account {
  provider: "discord";
  /** Discord application used for this session */
  clientId: string;
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  avatar: string | null;
  accessToken: string;
  signedInAt: number;
  verified: boolean;
}

const ACCOUNT_KEY = "creatorz.account.v1";
const GUEST_KEY = "creatorz.guest.v1";
const CLIENT_KEY = "creatorz.discord.clientId";
/** Creatorz's own Discord application: offered as an opt-in, never imposed. The sign-in Client ID
 * is the USER's own by default (empty in the field) — set yours in Settings → Account or on the
 * sign-in screen. An empty field falls back to this official app so sign-in still works. */
export const DEFAULT_DISCORD_CLIENT_ID = "1524777915647000726";

/** Effective ID for a sign-in: the user's own when set, otherwise the official Creatorz app. */
export function effectiveDiscordClientId(stored?: string | null): string {
  const clean = (stored ?? "").replace(/[^\d]/g, "");
  return clean || DEFAULT_DISCORD_CLIENT_ID;
}
/** Must match the redirect registered in the Discord Developer Portal exactly. */
export const DISCORD_REDIRECT_URI = "http://127.0.0.1:53134/callback";

function readAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as Account;
    return a?.id && a?.accessToken ? { ...a, clientId: effectiveDiscordClientId(a.clientId) } : null;
  } catch {
    return null;
  }
}

function readGuest(): boolean {
  try {
    return localStorage.getItem(GUEST_KEY) === "1";
  } catch {
    return false;
  }
}

function persist(a: Account | null) {
  try {
    if (a) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    /* storage full */
  }
}

/** Discord's default avatars are picked from the snowflake. */
export function avatarUrl(a: Pick<Account, "id" | "avatar">): string {
  if (a.avatar) return `https://cdn.discordapp.com/avatars/${a.id}/${a.avatar}.png?size=128`;
  try {
    const index = Number((BigInt(a.id) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  } catch {
    return `https://cdn.discordapp.com/embed/avatars/0.png`;
  }
}

interface AuthState {
  account: Account | null;
  guest: boolean;
  /** Client ID of the Discord application used for sign-in */
  clientId: string;
  status: "idle" | "signing" | "error";
  error: string | null;
  /** True once the stored session has been read */
  hydrated: boolean;
  hydrate: () => void;
  setClientId: (id: string) => void;
  signIn: (clientId?: string) => Promise<Account | null>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
  cancelGuest: () => void;
}

export const useAuth = create<AuthState>((set, get) => ({
  account: readAccount(),
  guest: readGuest(),
  // The user's OWN Discord app ID, empty by default: the field is theirs to configure.
  // Storing the official ID here made it look hard-coded (pre-filled, undeletable-by-intent).
  clientId: (() => {
    try {
      return (localStorage.getItem(CLIENT_KEY) ?? "").replace(/[^\d]/g, "");
    } catch {
      return "";
    }
  })(),
  status: "idle",
  error: null,
  hydrated: false,

  hydrate: () => {
    const account = readAccount();
    set({ account, guest: readGuest(), hydrated: true });
    if (account) logger.info("auth", `Signed in as ${account.displayName}`);
  },

  setClientId: (id) => {
    const clean = id.replace(/[^\d]/g, "").slice(0, 24);
    set({ clientId: clean });
    try {
      localStorage.setItem(CLIENT_KEY, clean);
    } catch {
      /* ignore */
    }
  },

  signIn: async (clientId) => {
    // The user's own app when they set one; the official Creatorz app only as a fallback.
    const id = effectiveDiscordClientId(clientId ?? get().clientId);
    get().setClientId(id);
    set({ status: "signing", error: null });
    try {
      const p = await ipc.discordLogin(id);
      if (!p.id || !p.token) throw new Error("Discord did not return an account.");
      const account: Account = {
        provider: "discord",
        clientId: id,
        id: p.id,
        username: p.username ?? "discord",
        displayName: p.globalName || p.username || "Discord user",
        email: p.email,
        avatar: p.avatar,
        accessToken: p.token,
        signedInAt: Date.now(),
        verified: p.verified ?? false,
      };
      persist(account);
      try {
        localStorage.setItem(GUEST_KEY, "0");
      } catch {
        /* ignore */
      }
      set({ account, guest: false, status: "idle", error: null });
      logger.info("auth", `Signed in as ${account.displayName}${account.email ? ` <${account.email}>` : ""}`);
      return account;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      set({ status: "error", error: message });
      logger.warn("auth", `Sign-in failed: ${message}`);
      return null;
    }
  },

  signOut: async () => {
    const account = get().account;
    const token = account?.accessToken;
    persist(null);
    set({ account: null, guest: false, status: "idle", error: null });
    try {
      localStorage.setItem(GUEST_KEY, "0");
    } catch {
      /* ignore */
    }
    if (token) await ipc.discordLogout(token, account?.clientId || get().clientId);
    logger.info("auth", "Signed out");
  },

  continueAsGuest: () => {
    try {
      localStorage.setItem(GUEST_KEY, "1");
    } catch {
      /* ignore */
    }
    set({ guest: true });
    logger.info("auth", "Continuing without an account");
  },

  cancelGuest: () => {
    try {
      localStorage.setItem(GUEST_KEY, "0");
    } catch {
      /* ignore */
    }
    set({ guest: false });
  },
}));

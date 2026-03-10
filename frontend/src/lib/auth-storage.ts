export const USER_KEY = "kwacha_user";

export interface StoredUser {
  id: string;
  email: string;
  name: string | null;
  roles?: string[];
  authProviders?: Array<"google" | "facebook">;
}

export function setAuthSession(params: { user: StoredUser }) {
  if (typeof window === "undefined") return;
  localStorage.setItem(USER_KEY, JSON.stringify(params.user));
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(USER_KEY);
}

export function getAccessToken(): string | null {
  return null;
}

export function getRefreshToken(): string | null {
  return null;
}

export function hasStoredSession(): boolean {
  return Boolean(getStoredUser());
}

export function getStoredUser(): StoredUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredUser;
  } catch {
    return null;
  }
}

"use client";

const TOKEN_STORAGE_PREFIX = "zephyr_reg_token_";

export function saveRegistrationToken(registrationId: string, token: string): void {
  if (typeof window === "undefined" || !registrationId || !token) return;
  try {
    localStorage.setItem(`${TOKEN_STORAGE_PREFIX}${registrationId}`, token);
  } catch (err) {
    console.warn("Failed to store registration token in localStorage:", err);
  }
}

export function getStoredRegistrationToken(registrationId: string): string | null {
  if (typeof window === "undefined" || !registrationId) return null;
  try {
    return localStorage.getItem(`${TOKEN_STORAGE_PREFIX}${registrationId}`);
  } catch {
    return null;
  }
}

export function listStoredRegistrationEntries(): Array<{
  registrationId: string;
  token: string;
}> {
  if (typeof window === "undefined") return [];
  try {
    const entries: Array<{ registrationId: string; token: string }> = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(TOKEN_STORAGE_PREFIX)) continue;
      const registrationId = key.slice(TOKEN_STORAGE_PREFIX.length);
      const token = localStorage.getItem(key);
      if (registrationId && token) {
        entries.push({ registrationId, token });
      }
    }
    return entries;
  } catch {
    return [];
  }
}

export function clearRegistrationToken(registrationId: string): void {
  if (typeof window === "undefined" || !registrationId) return;
  try {
    localStorage.removeItem(`${TOKEN_STORAGE_PREFIX}${registrationId}`);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Removes any `#token=...` hash fragment or legacy `?token=...` query parameter
 * from the browser URL so credentials do not linger in history or screenshots.
 */
export function scrubRegistrationTokenFromUrl(): void {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let mutated = false;

    if (url.hash) {
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
      if (hashParams.has("token")) {
        hashParams.delete("token");
        const remaining = hashParams.toString();
        url.hash = remaining ? `#${remaining}` : "";
        mutated = true;
      }
    }

    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      mutated = true;
    }

    if (mutated) {
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  } catch {
    // Ignore URL mutation errors
  }
}

export function getRegistrationTokenFromUrl(): string | null {
  if (typeof window === "undefined") return null;

  // Check URL hash first (#token=...)
  const hash = window.location.hash;
  if (hash) {
    const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
    const tokenFromHash = hashParams.get("token");
    if (tokenFromHash) return tokenFromHash;
  }

  // Migration fallback for legacy emailed links (?token=...)
  const searchParams = new URLSearchParams(window.location.search);
  return searchParams.get("token");
}

export function resolveRegistrationToken(registrationId: string): string | null {
  const urlToken = getRegistrationTokenFromUrl();
  if (urlToken) {
    saveRegistrationToken(registrationId, urlToken);
    scrubRegistrationTokenFromUrl();
    return urlToken;
  }
  return getStoredRegistrationToken(registrationId);
}

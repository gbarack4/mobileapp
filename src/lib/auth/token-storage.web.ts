const REFRESH_TOKEN_KEY = "instructor_hub.cognito.refresh_token.v1";
// Written by older builds when signing out for inactivity; cleaned up on sign-out.
const LEGACY_EXPIRY_NOTICE_KEY = "instructor_hub.cognito.expiry_notice.v1";

// The refresh token lives in localStorage so the session survives closing and
// reopening the browser. Older builds used sessionStorage; migrate once.
export function readRefreshToken(): Promise<string | null> {
  return Promise.resolve().then(() => {
    if (typeof window === "undefined") {
      return null;
    }

    const stored = window.localStorage.getItem(REFRESH_TOKEN_KEY);
    if (stored) return stored;

    const legacy = window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (!legacy) return null;
    window.localStorage.setItem(REFRESH_TOKEN_KEY, legacy);
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    return legacy;
  });
}

export function writeRefreshToken(refreshToken: string): Promise<void> {
  return Promise.resolve().then(() => {
    if (!refreshToken.trim()) {
      throw new Error("Cannot store an empty Cognito refresh token");
    }

    if (typeof window === "undefined") {
      throw new TypeError("Cannot store a Cognito refresh token on the server");
    }

    window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  });
}

export function removeRefreshToken(): Promise<void> {
  return Promise.resolve().then(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    window.sessionStorage.removeItem(LEGACY_EXPIRY_NOTICE_KEY);
  });
}

import * as SecureStore from "expo-secure-store";

const REFRESH_TOKEN_KEY = "instructor_hub.cognito.refresh_token.v1";
// Written by older builds when signing out for inactivity; cleaned up on sign-out.
const LEGACY_EXPIRY_NOTICE_KEY = "instructor_hub.cognito.expiry_notice.v1";

export function readRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export function writeRefreshToken(refreshToken: string): Promise<void> {
  if (!refreshToken.trim()) {
    return Promise.reject(
      new Error("Cannot store an empty Cognito refresh token"),
    );
  }

  return SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
}

export async function removeRefreshToken(): Promise<void> {
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  await SecureStore.deleteItemAsync(LEGACY_EXPIRY_NOTICE_KEY).catch(
    () => undefined,
  );
}

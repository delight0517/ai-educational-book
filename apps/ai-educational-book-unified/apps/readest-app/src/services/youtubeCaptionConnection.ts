import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { type as osType } from '@tauri-apps/plugin-os';
import { isTauriAppPlatform } from '@/services/environment';
import { PersistedOAuth } from '@/services/sync/providers/oauth/persistedOAuth';
import { createKeychainTokenPersistence } from '@/services/sync/providers/oauth/keychainTokenStore';
import type { TokenPersistence } from '@/services/sync/providers/oauth/keychainTokenStore';
import { runDesktopDeepLinkOAuth } from '@/services/sync/providers/oauth/oauthDesktop';
import { runAndroidOAuth } from '@/services/sync/providers/oauth/oauthAndroid';
import { runIosOAuth } from '@/services/sync/providers/oauth/oauthIos';
import { type FetchFn, type TokenSet } from '@/services/sync/providers/oauth/tokenEndpoint';
import {
  buildGoogleOAuthConfig,
  GOOGLE_TOKEN_ENDPOINT,
} from '@/services/sync/providers/gdrive/googleOAuthConfig';
import { getGoogleClientId } from '@/services/sync/providers/gdrive/buildGoogleDriveProvider';
import {
  fetchEditableYouTubeCaptions,
  parseYouTubeVideoId,
  type YouTubeCaptionTranscript,
} from './youtubeCaptions';

export const YOUTUBE_FORCE_SSL_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const TOKEN_KEY = 'youtube_caption_tokens_v1';
const TOKEN_LABEL = 'YouTube captions';
const nativeFetch = tauriFetch as unknown as FetchFn;

const resolveOAuthRunner = () => {
  try {
    const os = osType();
    if (os === 'android') return runAndroidOAuth;
    if (os === 'ios') return runIosOAuth;
  } catch {
    // osType is available only inside a Tauri app; requireNativeOAuth guards this path.
  }
  return runDesktopDeepLinkOAuth;
};

export const buildYouTubeCaptionOAuthConfig = (clientId: string) =>
  buildGoogleOAuthConfig(clientId, YOUTUBE_FORCE_SSL_SCOPE);

const requireNativeOAuth = async (): Promise<{
  clientId: string;
  fetchFn: FetchFn;
  persistence: TokenPersistence;
}> => {
  if (!isTauriAppPlatform()) {
    throw new Error('YouTube caption access is available in the installed desktop app only.');
  }
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error('Google YouTube OAuth is not configured in this build.');
  const persistence = await createKeychainTokenPersistence(TOKEN_KEY, TOKEN_LABEL);
  if (!persistence) throw new Error('Secure OS storage is unavailable for YouTube authorization.');
  return { clientId, fetchFn: nativeFetch, persistence };
};

const createAuth = ({
  clientId,
  fetchFn,
  persistence,
  initialTokens,
}: {
  clientId: string;
  fetchFn: FetchFn;
  persistence: TokenPersistence;
  initialTokens?: TokenSet;
}) =>
  new PersistedOAuth({
    clientId,
    tokenEndpoint: GOOGLE_TOKEN_ENDPOINT,
    fetchFn,
    persistence,
    providerLabel: TOKEN_LABEL,
    resolveAccountLabel: async () => null,
    initialTokens,
  });

/** Call only from the visible, user-initiated Connect button. */
export const connectYouTubeCaptionAccount = async (): Promise<void> => {
  const runtime = await requireNativeOAuth();
  const tokens = await resolveOAuthRunner()(
    buildYouTubeCaptionOAuthConfig(runtime.clientId),
    runtime.fetchFn,
  );
  // Keep this grant in a separate keychain slot from Google Drive.
  await runtime.persistence.save(tokens);
};

export const hasYouTubeCaptionAccount = async (): Promise<boolean> => {
  if (!isTauriAppPlatform()) return false;
  const runtime = await requireNativeOAuth();
  return Boolean((await runtime.persistence.load())?.refreshToken);
};

/** Remove only this app's saved YouTube refresh token from this device. */
export const disconnectYouTubeCaptionAccount = async (): Promise<void> => {
  const runtime = await requireNativeOAuth();
  await runtime.persistence.clear();
};

/** User-triggered import. The access token is sent only in the Authorization header. */
export const importEditableYouTubeCaption = async (
  rawUrl: string,
  preferredLanguage?: string,
): Promise<YouTubeCaptionTranscript> => {
  const videoId = parseYouTubeVideoId(rawUrl);
  if (!videoId) throw new Error('Enter an HTTPS YouTube video URL.');
  const runtime = await requireNativeOAuth();
  const accessToken = await createAuth(runtime).getAccessToken();
  return fetchEditableYouTubeCaptions({
    videoId,
    accessToken,
    fetchFn: runtime.fetchFn,
    preferredLanguage,
  });
};

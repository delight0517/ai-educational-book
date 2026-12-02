import type { FetchFn } from '@/services/sync/providers/oauth/tokenEndpoint';

const YOUTUBE_API_ROOT = 'https://www.googleapis.com/youtube/v3';
export const MAX_YOUTUBE_CAPTION_BYTES = 4 * 1024 * 1024;

export type YouTubeCaptionErrorCode =
  | 'invalid-video'
  | 'auth-required'
  | 'access-denied'
  | 'no-captions'
  | 'too-large'
  | 'empty-transcript'
  | 'request-failed';

export class YouTubeCaptionError extends Error {
  constructor(
    message: string,
    readonly code: YouTubeCaptionErrorCode,
  ) {
    super(message);
    this.name = 'YouTubeCaptionError';
  }
}

export interface YouTubeCaptionTranscript {
  language: string;
  transcript: string;
}

interface CaptionTrack {
  id?: unknown;
  snippet?: {
    language?: unknown;
    trackKind?: unknown;
    status?: unknown;
  };
}

interface CaptionListResponse {
  items?: CaptionTrack[];
}

/** Accept only standard YouTube HTTPS video URLs; never forward arbitrary URLs to Google. */
export const parseYouTubeVideoId = (rawUrl: string): string | null => {
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    if (host === 'youtu.be') {
      id = url.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else if (/^\/(?:embed|shorts)\//.test(url.pathname)) {
        id = url.pathname.split('/')[2] ?? null;
      }
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
};

const selectTrack = (items: CaptionTrack[], preferredLanguage?: string): CaptionTrack | null => {
  const tracks = items.filter(
    (track) =>
      typeof track.id === 'string' &&
      track.id.length > 0 &&
      typeof track.snippet?.language === 'string' &&
      track.snippet.status !== 'failed',
  );
  if (preferredLanguage) {
    const preferred = tracks.find((track) => track.snippet?.language === preferredLanguage);
    if (preferred) return preferred;
  }
  return tracks.find((track) => track.snippet?.trackKind !== 'ASR') ?? tracks[0] ?? null;
};

const readApiError = (status: number, stage: 'list' | 'download'): YouTubeCaptionError => {
  if (status === 401) {
    return new YouTubeCaptionError(
      'Google YouTube authorization expired or is missing; reconnect the account.',
      'auth-required',
    );
  }
  if (status === 403) {
    return new YouTubeCaptionError(
      'YouTube denied caption access. The account must be allowed to edit this video; check the consent scope and API quota.',
      'access-denied',
    );
  }
  if (status === 404) {
    return new YouTubeCaptionError('No accessible YouTube caption track was found.', 'no-captions');
  }
  return new YouTubeCaptionError(
    'YouTube caption ' + stage + ' failed with HTTP ' + status + '.',
    'request-failed',
  );
};

/**
 * Downloads one original-language WebVTT caption track for a video the
 * authorized account may edit. Listing costs 50 quota units and downloading
 * costs 200; this runs only after the user explicitly asks to import.
 */
export const fetchEditableYouTubeCaptions = async ({
  videoId,
  accessToken,
  fetchFn,
  preferredLanguage,
}: {
  videoId: string;
  accessToken: string;
  fetchFn: FetchFn;
  preferredLanguage?: string;
}): Promise<YouTubeCaptionTranscript> => {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    throw new YouTubeCaptionError('Enter a valid YouTube video URL first.', 'invalid-video');
  }
  if (!accessToken.trim()) {
    throw new YouTubeCaptionError('Connect a YouTube account first.', 'auth-required');
  }

  const listUrl = new URL(YOUTUBE_API_ROOT + '/captions');
  listUrl.searchParams.set('part', 'id,snippet');
  listUrl.searchParams.set('videoId', videoId);
  const listResponse = await fetchFn(listUrl.toString(), {
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!listResponse.ok) throw readApiError(listResponse.status, 'list');

  const list = (await listResponse.json()) as CaptionListResponse;
  const track = selectTrack(Array.isArray(list.items) ? list.items : [], preferredLanguage);
  if (!track || typeof track.id !== 'string' || typeof track.snippet?.language !== 'string') {
    throw new YouTubeCaptionError('No downloadable caption track was found.', 'no-captions');
  }

  const downloadUrl = new URL(YOUTUBE_API_ROOT + '/captions/' + encodeURIComponent(track.id));
  downloadUrl.searchParams.set('tfmt', 'vtt');
  const downloadResponse = await fetchFn(downloadUrl.toString(), {
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!downloadResponse.ok) throw readApiError(downloadResponse.status, 'download');

  const declaredSize = Number(downloadResponse.headers.get('content-length') ?? 0);
  if (declaredSize > MAX_YOUTUBE_CAPTION_BYTES) {
    throw new YouTubeCaptionError('The caption file is larger than 4 MB.', 'too-large');
  }
  const transcript = await downloadResponse.text();
  if (new TextEncoder().encode(transcript).byteLength > MAX_YOUTUBE_CAPTION_BYTES) {
    throw new YouTubeCaptionError('The caption file is larger than 4 MB.', 'too-large');
  }
  if (!transcript.trim()) {
    throw new YouTubeCaptionError('The selected caption track is empty.', 'empty-transcript');
  }
  return { language: track.snippet.language, transcript };
};

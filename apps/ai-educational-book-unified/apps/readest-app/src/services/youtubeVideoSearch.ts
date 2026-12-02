import { clearSecureItem, getSecureItem, setSecureItem } from '@/utils/bridge';

const YOUTUBE_API_KEY_STORAGE = 'aieb.youtube-data-api-key.v1';
const YOUTUBE_SEARCH_ENABLED_STORAGE = 'aieb.youtube-search-enabled.v1';
const YOUTUBE_SEARCH_ENDPOINT = 'https://www.googleapis.com/youtube/v3/search';
const MAX_QUERY_LENGTH = 180;
const MAX_RESULTS = 5;

export interface YouTubeVideoSearchResult {
  videoId: string;
  title: string;
  description: string;
  channelTitle: string;
  publishedAt: string;
  url: string;
}

export class YouTubeVideoSearchError extends Error {
  constructor(
    message: string,
    readonly code: 'key-required' | 'credential-store' | 'api' | 'query',
  ) {
    super(message);
    this.name = 'YouTubeVideoSearchError';
  }
}

function throwSecureStoreError(error?: string): never {
  throw new YouTubeVideoSearchError(
    error ? '기기 보안 저장소를 사용할 수 없습니다.' : '기기 보안 저장에 실패했습니다.',
    'credential-store',
  );
}

export async function saveYouTubeDataApiKey(rawKey: string): Promise<void> {
  const key = rawKey.trim();
  if (!/^[A-Za-z0-9_-]{20,256}$/.test(key)) {
    throw new YouTubeVideoSearchError('YouTube API 키 형식을 확인해 주세요.', 'query');
  }
  const result = await setSecureItem({ key: YOUTUBE_API_KEY_STORAGE, value: key });
  if (!result.success) throwSecureStoreError(result.error);
}

export async function hasYouTubeDataApiKey(): Promise<boolean> {
  const result = await getSecureItem({ key: YOUTUBE_API_KEY_STORAGE });
  if (result.error) throwSecureStoreError(result.error);
  return Boolean(result.value?.trim());
}

export async function clearYouTubeDataApiKey(): Promise<void> {
  const result = await clearSecureItem({ key: YOUTUBE_API_KEY_STORAGE });
  if (!result.success) throwSecureStoreError(result.error);
}

export async function readYouTubeSearchEnabled(): Promise<boolean> {
  const result = await getSecureItem({ key: YOUTUBE_SEARCH_ENABLED_STORAGE });
  if (result.error) throwSecureStoreError(result.error);
  return result.value === 'enabled';
}

export async function saveYouTubeSearchEnabled(enabled: boolean): Promise<void> {
  const result = await setSecureItem({
    key: YOUTUBE_SEARCH_ENABLED_STORAGE,
    value: enabled ? 'enabled' : 'disabled',
  });
  if (!result.success) throwSecureStoreError(result.error);
}

function cleanQuery(rawQuery: string): string {
  return rawQuery
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[<>\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .trim();
}

export async function searchYouTubeVideos(
  rawQuery: string,
  fetcher: typeof fetch = fetch,
): Promise<YouTubeVideoSearchResult[]> {
  const query = cleanQuery(rawQuery);
  if (!query) throw new YouTubeVideoSearchError('검색어가 비어 있습니다.', 'query');

  const stored = await getSecureItem({ key: YOUTUBE_API_KEY_STORAGE });
  if (stored.error) throwSecureStoreError(stored.error);
  const apiKey = stored.value?.trim();
  if (!apiKey) {
    throw new YouTubeVideoSearchError(
      'YouTube 검색 키가 없습니다. 검색 설정에 제한된 API 키를 저장해 주세요.',
      'key-required',
    );
  }

  const url = new URL(YOUTUBE_SEARCH_ENDPOINT);
  url.search = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: String(MAX_RESULTS),
    safeSearch: 'moderate',
    regionCode: 'KR',
    relevanceLanguage: 'ko',
    q: query,
  }).toString();

  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      headers: { Accept: 'application/json', 'X-Goog-Api-Key': apiKey },
    });
  } catch {
    throw new YouTubeVideoSearchError('YouTube 검색 서비스에 연결할 수 없습니다.', 'api');
  }
  if (!response.ok) {
    throw new YouTubeVideoSearchError(
      response.status === 403
        ? 'YouTube 검색 권한, API 키 제한 또는 일일 할당량을 확인해 주세요.'
        : `YouTube 검색 요청이 실패했습니다 (HTTP ${response.status}).`,
      'api',
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new YouTubeVideoSearchError('YouTube 검색 응답을 읽을 수 없습니다.', 'api');
  }
  if (!payload || typeof payload !== 'object' || !('items' in payload)) return [];

  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  return items
    .flatMap((item): YouTubeVideoSearchResult[] => {
      if (!item || typeof item !== 'object') return [];
      const row = item as {
        id?: { videoId?: unknown };
        snippet?: {
          title?: unknown;
          description?: unknown;
          channelTitle?: unknown;
          publishedAt?: unknown;
        };
      };
      const videoId = row.id?.videoId;
      const snippet = row.snippet;
      if (typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || !snippet) {
        return [];
      }
      const title = typeof snippet.title === 'string' ? snippet.title.trim().slice(0, 240) : '';
      if (!title) return [];
      return [
        {
          videoId,
          title,
          description:
            typeof snippet.description === 'string' ? snippet.description.trim().slice(0, 600) : '',
          channelTitle:
            typeof snippet.channelTitle === 'string'
              ? snippet.channelTitle.trim().slice(0, 120)
              : '',
          publishedAt:
            typeof snippet.publishedAt === 'string' ? snippet.publishedAt.slice(0, 40) : '',
          url: `https://www.youtube.com/watch?v=${videoId}`,
        },
      ];
    })
    .slice(0, MAX_RESULTS);
}

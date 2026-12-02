import { beforeEach, describe, expect, it, vi } from 'vitest';

const { clearSecureItem, getSecureItem, setSecureItem } = vi.hoisted(() => ({
  clearSecureItem: vi.fn(),
  getSecureItem: vi.fn(),
  setSecureItem: vi.fn(),
}));
vi.mock('@/utils/bridge', () => ({ clearSecureItem, getSecureItem, setSecureItem }));

import {
  clearYouTubeDataApiKey,
  hasYouTubeDataApiKey,
  readYouTubeSearchEnabled,
  saveYouTubeDataApiKey,
  saveYouTubeSearchEnabled,
  searchYouTubeVideos,
  YouTubeVideoSearchError,
} from '@/services/youtubeVideoSearch';

describe('YouTube public video search', () => {
  beforeEach(() => {
    clearSecureItem.mockReset().mockResolvedValue({ success: true });
    getSecureItem.mockReset().mockResolvedValue({ value: undefined });
    setSecureItem.mockReset().mockResolvedValue({ success: true });
  });

  it('stores the API key only through the native secure store', async () => {
    const key = 'AIzaSyExampleRestrictedPublicApiKey123';
    await saveYouTubeDataApiKey(key);

    expect(setSecureItem).toHaveBeenCalledWith({
      key: 'aieb.youtube-data-api-key.v1',
      value: key,
    });
    expect(await hasYouTubeDataApiKey()).toBe(false);
  });

  it('rejects malformed keys without persisting them', async () => {
    await expect(saveYouTubeDataApiKey('key with spaces')).rejects.toMatchObject({
      code: 'query',
    });
    expect(setSecureItem).not.toHaveBeenCalled();
  });

  it('persists the user-controlled search consent in the secure store', async () => {
    await saveYouTubeSearchEnabled(true);
    expect(setSecureItem).toHaveBeenCalledWith({
      key: 'aieb.youtube-search-enabled.v1',
      value: 'enabled',
    });

    getSecureItem.mockResolvedValue({ value: 'enabled' });
    await expect(readYouTubeSearchEnabled()).resolves.toBe(true);
  });

  it('uses a bounded Korean public search and returns only validated video links', async () => {
    getSecureItem.mockResolvedValue({
      value: 'AIzaSyExampleRestrictedPublicApiKey123',
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: { videoId: 'abcdefghijk' },
              snippet: {
                title: '인터뷰 영상',
                description: '설명',
                channelTitle: '교육 채널',
                publishedAt: '2026-12-02T00:00:00Z',
              },
            },
            { id: { videoId: 'not-a-valid-id' }, snippet: { title: 'invalid' } },
            { id: { videoId: 'lmnopqrstuv' }, snippet: { title: '두 번째 결과' } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await searchYouTubeVideos('물리학 인터뷰 https://private.example/path', fetcher);

    expect(result).toHaveLength(2);
    expect(result[0]?.url).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    const request = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(request.origin + request.pathname).toBe('https://www.googleapis.com/youtube/v3/search');
    expect(request.searchParams.get('part')).toBe('snippet');
    expect(request.searchParams.get('type')).toBe('video');
    expect(request.searchParams.get('maxResults')).toBe('5');
    expect(request.searchParams.get('safeSearch')).toBe('moderate');
    expect(request.searchParams.get('q')).toBe('물리학 인터뷰');
    expect(request.searchParams.get('q')).not.toContain('private.example');
    expect(request.searchParams.has('key')).toBe(false);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('X-Goog-Api-Key')).toBe(
      'AIzaSyExampleRestrictedPublicApiKey123',
    );
  });

  it('does not call the API when no key is stored', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(searchYouTubeVideos('물리학 인터뷰', fetcher)).rejects.toBeInstanceOf(
      YouTubeVideoSearchError,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not expose API errors or key values in thrown messages', async () => {
    const key = 'AIzaSyExampleRestrictedPublicApiKey123';
    getSecureItem.mockResolvedValue({ value: key });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('private error body', { status: 403 }));

    await expect(searchYouTubeVideos('물리학 인터뷰', fetcher)).rejects.toMatchObject({
      code: 'api',
      message: 'YouTube 검색 권한, API 키 제한 또는 일일 할당량을 확인해 주세요.',
    });
    await expect(
      searchYouTubeVideos('물리학 인터뷰', fetcher).catch((error) => error.message),
    ).resolves.not.toContain(key);
  });

  it('clears the stored API key without revealing it', async () => {
    await clearYouTubeDataApiKey();
    expect(clearSecureItem).toHaveBeenCalledWith({ key: 'aieb.youtube-data-api-key.v1' });
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  fetchEditableYouTubeCaptions,
  MAX_YOUTUBE_CAPTION_BYTES,
  parseYouTubeVideoId,
  YouTubeCaptionError,
} from '@/services/youtubeCaptions';

describe('YouTube caption retrieval', () => {
  it('accepts supported HTTPS video URLs and rejects unrelated or unsafe URLs', () => {
    expect(parseYouTubeVideoId('https://www.youtube.com/watch?v=abcdefghijk')).toBe('abcdefghijk');
    expect(parseYouTubeVideoId('https://youtu.be/abcdefghijk?t=4')).toBe('abcdefghijk');
    expect(parseYouTubeVideoId('https://youtube.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(parseYouTubeVideoId('http://youtube.com/watch?v=abcdefghijk')).toBeNull();
    expect(parseYouTubeVideoId('https://youtube.com.evil.example/watch?v=abcdefghijk')).toBeNull();
    expect(parseYouTubeVideoId('https://youtube.com/watch?v=short')).toBeNull();
  });

  it('requests and downloads the preferred track using only Authorization headers', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              { id: 'asr-track', snippet: { language: 'en', trackKind: 'ASR' } },
              { id: 'manual-track', snippet: { language: 'ko', trackKind: 'standard' } },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n안녕하세요', { status: 200 }),
      );

    const result = await fetchEditableYouTubeCaptions({
      videoId: 'abcdefghijk',
      accessToken: 'private-token',
      fetchFn,
      preferredLanguage: 'ko',
    });

    expect(result.language).toBe('ko');
    expect(result.transcript).toContain('WEBVTT');
    const firstUrl = new URL(fetchFn.mock.calls[0]![0] as string);
    const secondUrl = new URL(fetchFn.mock.calls[1]![0] as string);
    expect(firstUrl.pathname).toBe('/youtube/v3/captions');
    expect(firstUrl.searchParams.get('videoId')).toBe('abcdefghijk');
    expect(secondUrl.pathname).toBe('/youtube/v3/captions/manual-track');
    expect(secondUrl.searchParams.get('tfmt')).toBe('vtt');
    for (const [url, init] of fetchFn.mock.calls) {
      expect(init?.headers).toEqual({ Authorization: 'Bearer private-token' });
      expect(String(url)).not.toContain('private-token');
    }
  });

  it('prefers a manual track when no language is specified', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              { id: 'asr-track', snippet: { language: 'en', trackKind: 'ASR' } },
              { id: 'manual-track', snippet: { language: 'fr', trackKind: 'standard' } },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response('WEBVTT\n\nhello', { status: 200 }));

    await fetchEditableYouTubeCaptions({
      videoId: 'abcdefghijk',
      accessToken: 'token',
      fetchFn,
    });
    expect(String(fetchFn.mock.calls[1]![0])).toContain('/captions/manual-track?');
  });

  it('maps permission failures and rejects missing or oversized tracks', async () => {
    const deniedFetch = vi.fn().mockResolvedValue(new Response('', { status: 403 }));
    await expect(
      fetchEditableYouTubeCaptions({
        videoId: 'abcdefghijk',
        accessToken: 'token',
        fetchFn: deniedFetch,
      }),
    ).rejects.toMatchObject({ code: 'access-denied' });

    const noTrackFetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await expect(
      fetchEditableYouTubeCaptions({
        videoId: 'abcdefghijk',
        accessToken: 'token',
        fetchFn: noTrackFetch,
      }),
    ).rejects.toMatchObject({ code: 'no-captions' });

    const oversizedFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: 'track', snippet: { language: 'en' } }] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response('v'.repeat(MAX_YOUTUBE_CAPTION_BYTES + 1), { status: 200 }),
      );
    await expect(
      fetchEditableYouTubeCaptions({
        videoId: 'abcdefghijk',
        accessToken: 'token',
        fetchFn: oversizedFetch,
      }),
    ).rejects.toBeInstanceOf(YouTubeCaptionError);
    expect(oversizedFetch).toHaveBeenCalledTimes(2);
  });
});

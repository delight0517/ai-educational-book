import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PUBLISH_DESTINATIONS,
  buildIdempotencyKey,
  executeBlogPublishWithConfirmation,
  isValidCanonicalPostUrl,
  prepareBlogPublishPreview,
} from '@/services/blogPublishPreview';

describe('blogPublishPreview', () => {
  it('generates deterministic idempotency keys for safe retries', () => {
    const k1 = buildIdempotencyKey('book-1', 'secom-draft', 'My Book');
    const k2 = buildIdempotencyKey('book-1', 'secom-draft', 'My Book');
    const k3 = buildIdempotencyKey('book-1', '3f-browser-draft', 'My Book');

    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('defaults to draft-only destinations and blocks when disconnected', () => {
    const dest = DEFAULT_PUBLISH_DESTINATIONS[0]!;
    expect(dest.mode).toBe('draft');
    expect(dest.connected).toBe(false);

    const preview = prepareBlogPublishPreview(
      { bookId: 'book-1', title: '테스트 도서', bodyMarkdown: '본문 내용입니다.' },
      dest,
    );
    expect(preview.requiresExplicitConfirmation).toBe(true);
    expect(preview.canPublish).toBe(false);
    expect(preview.blockReason).toContain('연결 계약');
  });

  it('requires explicit user confirmation before external publish', () => {
    const connectedDraft = { ...DEFAULT_PUBLISH_DESTINATIONS[0]!, connected: true };
    const preview = prepareBlogPublishPreview(
      { bookId: 'book-1', title: '테스트 도서', bodyMarkdown: '본문 내용입니다.' },
      connectedDraft,
    );

    const blocked = executeBlogPublishWithConfirmation(
      preview,
      false,
      'https://example.com/posts/1',
    );
    expect(blocked.status).toBe('blocked');
    expect(blocked.message).toContain('명시적 확인');

    const ok = executeBlogPublishWithConfirmation(
      preview,
      true,
      'https://example.com/posts/1',
    );
    expect(ok.status).toBe('draft_saved');
    expect(ok.canonicalPostUrl).toBe('https://example.com/posts/1');
  });

  it('rejects non-HTTPS canonical post URLs', () => {
    expect(isValidCanonicalPostUrl('http://example.com/post')).toBe(false);
    expect(isValidCanonicalPostUrl('https://example.com/post')).toBe(true);
  });
});

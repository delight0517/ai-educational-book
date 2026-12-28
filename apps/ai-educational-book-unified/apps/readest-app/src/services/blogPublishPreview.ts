export type PublishDestinationId = 'secom-draft' | '3f-browser-draft';

export interface PublishDestination {
  id: PublishDestinationId;
  label: string;
  mode: 'draft' | 'live';
  connected: boolean;
}

export interface BookPostDraft {
  bookId: string;
  title: string;
  bodyMarkdown: string;
  tags?: string[];
}

export interface PublishPreviewResult {
  destination: PublishDestination;
  idempotencyKey: string;
  formattedTitle: string;
  formattedExcerpt: string;
  requiresExplicitConfirmation: boolean;
  canPublish: boolean;
  blockReason?: string;
}

export interface PublishOutcome {
  status: 'draft_saved' | 'blocked' | 'failed';
  idempotencyKey: string;
  canonicalPostUrl?: string;
  message: string;
}

export const DEFAULT_PUBLISH_DESTINATIONS: PublishDestination[] = [
  {
    id: 'secom-draft',
    label: 'Secom Career Desk (테스트/초안)',
    mode: 'draft',
    connected: false,
  },
  {
    id: '3f-browser-draft',
    label: 'Only Chat 3F Browser (초안 미리보기)',
    mode: 'draft',
    connected: false,
  },
];

export function buildIdempotencyKey(bookId: string, destinationId: PublishDestinationId, title: string): string {
  const normalized = `${bookId.trim()}::${destinationId}::${title.trim().toLowerCase()}`;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `aieb-pub-${destinationId}-${(hash >>> 0).toString(16)}`;
}

export function isValidCanonicalPostUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function prepareBlogPublishPreview(
  draft: BookPostDraft,
  destination: PublishDestination,
): PublishPreviewResult {
  const trimmedTitle = draft.title.trim();
  const trimmedBody = draft.bodyMarkdown.trim();
  const idempotencyKey = buildIdempotencyKey(draft.bookId, destination.id, trimmedTitle);

  if (!trimmedTitle || !trimmedBody) {
    return {
      destination,
      idempotencyKey,
      formattedTitle: trimmedTitle,
      formattedExcerpt: trimmedBody.slice(0, 160),
      requiresExplicitConfirmation: true,
      canPublish: false,
      blockReason: '제목과 본문이 비어 있어 게시할 수 없습니다.',
    };
  }

  return {
    destination,
    idempotencyKey,
    formattedTitle: trimmedTitle,
    formattedExcerpt: trimmedBody.slice(0, 160),
    requiresExplicitConfirmation: true,
    canPublish: destination.connected,
    blockReason: destination.connected
      ? undefined
      : `${destination.label} 연결 계약이 아직 활성화되지 않았습니다.`,
  };
}

export function executeBlogPublishWithConfirmation(
  preview: PublishPreviewResult,
  confirmedByUser: boolean,
  canonicalPostUrl?: string,
): PublishOutcome {
  if (preview.requiresExplicitConfirmation && !confirmedByUser) {
    return {
      status: 'blocked',
      idempotencyKey: preview.idempotencyKey,
      message: '외부 게시 전 사용자의 명시적 확인이 필요합니다.',
    };
  }

  if (!preview.canPublish) {
    return {
      status: 'blocked',
      idempotencyKey: preview.idempotencyKey,
      message: preview.blockReason ?? '게시 대상이 연결되지 않았습니다.',
    };
  }

  if (!isValidCanonicalPostUrl(canonicalPostUrl)) {
    return {
      status: 'failed',
      idempotencyKey: preview.idempotencyKey,
      message: '유효한 HTTPS canonical post URL이 반환되지 않았습니다.',
    };
  }

  return {
    status: 'draft_saved',
    idempotencyKey: preview.idempotencyKey,
    canonicalPostUrl,
    message: `${preview.destination.label}에 초안이 안전하게 저장되었습니다.`,
  };
}

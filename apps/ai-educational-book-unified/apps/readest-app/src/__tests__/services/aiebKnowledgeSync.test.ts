import { describe, expect, it } from 'vitest';
import type { KnowledgeCard, KnowledgeWorkspace } from '@/services/aiebKnowledge';
import {
  AIEB_MAX_INLINE_MEDIA_BYTES,
  AIEB_OMITTED_MEDIA_PLACEHOLDER,
  AiebKnowledgeSyncEngine,
  mergeKnowledgeDelta,
  stripInlineMediaBlobs,
  type RemoteKnowledgeEnvelope,
} from '@/services/aiebKnowledgeSync';

function makeCard(id: string, title: string, updatedAtMs: number): KnowledgeCard {
  return {
    id,
    title,
    bucket: 'Projects',
    stage: 'capture',
    source: { label: 'Book', uri: null, locator: null },
    body: `Body for ${title}`,
    keywords: ['sync'],
    distilledSummaries: [],
    createdAtMs: 1000,
    updatedAtMs,
  };
}

function makeWorkspace(cards: KnowledgeCard[]): KnowledgeWorkspace {
  return {
    apiVersion: 1,
    schemaVersion: 1,
    generation: 1,
    profile: {
      id: 'default',
      name: 'Default',
      contractVersion: 1,
      mode: 'code_para',
      codeOrder: ['capture', 'organize', 'distill', 'express'],
      paraOrder: ['Projects', 'Areas', 'Resources', 'Archives'],
      linkProvider: 'local_only',
      modules: [],
      presentationTokens: {},
    },
    cards,
    links: [],
    draft: { cardIds: [], text: '' },
  };
}

describe('SYNC_CONTRACT_V1 aiebKnowledgeSync', () => {
  it('merges concurrent Mac and Windows card edits without overwriting distinct cards', () => {
    const localCardWin = makeCard('win-1', 'Windows Card', 2000);
    const localShared = makeCard('shared-1', 'Old Title', 1500);
    const remoteCardMac = makeCard('mac-1', 'Mac Card', 2100);
    const remoteShared = makeCard('shared-1', 'Updated On Mac', 2500);

    const local = makeWorkspace([localCardWin, localShared]);
    const remote: RemoteKnowledgeEnvelope = {
      contract_version: 1,
      revision: 4,
      server_now_ms: 3000,
      updated_by_device: 'mac',
      cards: [remoteCardMac, remoteShared],
      links: [],
      draft: { cardIds: [], text: '' },
      tombstones: { cards: {}, links: {} },
    };

    const merged = mergeKnowledgeDelta(local, remote, []);
    const byId = new Map(merged.cards.map((c) => [c.id, c]));
    expect(byId.get('win-1')?.title).toBe('Windows Card');
    expect(byId.get('mac-1')?.title).toBe('Mac Card');
    expect(byId.get('shared-1')?.title).toBe('Updated On Mac');
  });

  it('queues offline mutations as stale_offline and flushes when network returns', async () => {
    let online = false;
    let storedEnvelope: RemoteKnowledgeEnvelope | null = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      if (!online) {
        throw new Error('network unreachable');
      }
      const url = String(input);
      if (url.includes('/api/get')) {
        if (!storedEnvelope) {
          return new Response(JSON.stringify({ error: 'Not found' }), {
            status: 404,
            headers: { Date: 'Sun, 06 Dec 2026 04:30:00 GMT' },
          });
        }
        return new Response(JSON.stringify({ payload: storedEnvelope }), {
          status: 200,
          headers: { Date: 'Sun, 06 Dec 2026 04:30:00 GMT' },
        });
      }
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { payload: RemoteKnowledgeEnvelope };
      storedEnvelope = parsed.payload;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { Date: 'Sun, 06 Dec 2026 04:30:01 GMT' },
      });
    };

    const engine = new AiebKnowledgeSyncEngine({
      endpoints: ['https://example.workers.dev'],
      fetchImpl: fakeFetch,
      nowMs: () => Date.parse('Sun, 06 Dec 2026 04:29:50 GMT'),
    });

    const card = makeCard('c-offline', 'Created Offline', 5000);
    engine.enqueueOperation({
      entity_type: 'card',
      entity_id: card.id,
      action: 'INSERT',
      payload: { title: card.title },
    });
    expect(engine.getPendingOps()).toHaveLength(1);

    const offlineResult = await engine.syncNow(makeWorkspace([card]));
    expect(offlineResult.health.sync_state).toBe('stale_offline');
    expect(offlineResult.health.pending_ops).toBe(1);

    online = true;
    const onlineResult = await engine.syncNow(makeWorkspace([card]));
    expect(onlineResult.health.sync_state).toBe('synced');
    expect(onlineResult.health.pending_ops).toBe(0);
    expect(onlineResult.health.clock_offset_ms).toBe(11000);
    const finalEnvelope = storedEnvelope as { revision?: number; cards?: unknown[] } | null;
    expect(finalEnvelope?.revision).toBe(1);
    expect(finalEnvelope?.cards).toHaveLength(1);
  });

  it('distinguishes HTTP 401/403 auth_error from offline state', async () => {
    const authFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: 'Invalid pin' }), { status: 401 });

    const engine = new AiebKnowledgeSyncEngine({
      endpoints: ['https://example.workers.dev'],
      fetchImpl: authFetch,
    });

    const res = await engine.syncNow(makeWorkspace([]));
    expect(res.health.sync_state).toBe('auth_error');
    expect(res.health.last_error).toContain('401');
  });

  it('strips oversized inline base64 media blobs while keeping external links', () => {
    const bigB64 = 'A'.repeat(AIEB_MAX_INLINE_MEDIA_BYTES + 1024);
    const ws = makeWorkspace([
      {
        ...makeCard('media-1', 'Image Card', 2000),
        body: `inline: data:image/png;base64,${bigB64} url: https://cdn.example.com/a.png`,
      },
    ]);

    const { sanitized, strippedCount } = stripInlineMediaBlobs(ws);
    expect(strippedCount).toBe(1);
    expect(sanitized.cards[0]?.body).toContain(AIEB_OMITTED_MEDIA_PLACEHOLDER);
    expect(sanitized.cards[0]?.body).toContain('https://cdn.example.com/a.png');
  });
});

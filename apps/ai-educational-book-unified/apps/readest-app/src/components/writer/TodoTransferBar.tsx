'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  countMovedLines,
  extractTodoItems,
  markMovedLines,
  removeMovedLines,
} from '@/services/todoTransfer';

interface TransferResult {
  status: 'delivered' | 'queued';
  requestId: string;
  message: string;
}

interface OutboxRecord {
  id: string;
  status: string;
  docId?: string;
  items?: string[];
}

interface Proposal {
  id: string;
  docId?: string;
  docTitle?: string;
  items: string[];
  reason?: string;
  createdAt?: string;
}

interface TodoTransferBarProps {
  docId: string;
  docTitle: string;
  /** Currently selected text in the editor (may be empty). */
  selectedSnippet: string;
  /** The live markdown body. */
  body: string;
  /** Replace the body (must persist it, like any other edit). */
  onApplyBody: (nextBody: string) => void;
}

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const todayLabel = () => new Date().toISOString().slice(0, 10);
const POLL_MS = 20_000;

const TodoTransferBar: React.FC<TodoTransferBarProps> = ({
  docId,
  docTitle,
  selectedSnippet,
  body,
  onApplyBody,
}) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const bodyRef = useRef(body);
  bodyRef.current = body;

  const movedCount = countMovedLines(body);
  const items = extractTodoItems(selectedSnippet);

  /** Mark lines only after For AI confirmed the transfer. */
  const applyMarkers = useCallback(
    (itemsToMark: string[]) => {
      const r = markMovedLines(bodyRef.current, itemsToMark);
      if (r.marked > 0) onApplyBody(r.body);
      return r;
    },
    [onApplyBody],
  );

  const transfer = useCallback(
    async (itemsToSend: string[], forDocId: string, forDocTitle: string) => {
      const res = await invoke<TransferResult>('for_ai_transfer_todo', {
        docId: forDocId,
        docTitle: forDocTitle,
        items: itemsToSend,
        dateLabel: todayLabel(),
      });
      return res;
    },
    [],
  );

  const handleTransfer = useCallback(async () => {
    if (!isTauri()) {
      setMessage('데스크톱 앱에서만 For AI로 옮길 수 있습니다.');
      return;
    }
    if (items.length === 0) {
      setMessage('옮길 글을 먼저 드래그해서 선택하세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await transfer(items, docId, docTitle);
      if (res.status === 'delivered') {
        const r = applyMarkers(items);
        setMessage(
          `For AI에 ${items.length}개를 기록했고 ${r.marked}줄을 ✅TODO로 표시했습니다.` +
            (r.unmatched.length ? ` (본문에서 못 찾은 ${r.unmatched.length}줄은 표시 안 함)` : ''),
        );
      } else {
        setMessage(`${res.message} (표시는 전달 확인 후 적용됩니다)`);
      }
    } catch (e) {
      // Nothing was recorded, so nothing is marked.
      setMessage(`For AI 기록 실패 — 표시하지 않았습니다: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }, [items, docId, docTitle, transfer, applyMarkers]);

  const handleRemove = useCallback(() => {
    if (movedCount === 0) return;
    if (
      !window.confirm(
        `✅TODO로 표시된 ${movedCount}줄을 삭제할까요?\nFor AI에 이미 기록된 항목만 표시되어 있습니다.`,
      )
    ) {
      return;
    }
    const r = removeMovedLines(bodyRef.current);
    onApplyBody(r.body);
    setMessage(`${r.removed}줄을 삭제했습니다.`);
  }, [movedCount, onApplyBody]);

  // Queued transfers: apply markers once an authorized tool delivered them.
  useEffect(() => {
    if (!isTauri()) return;
    let stop = false;
    const tick = async () => {
      try {
        const records = await invoke<OutboxRecord[]>('aieb_outbox_list');
        for (const rec of records) {
          if (stop) return;
          if (rec.status !== 'delivered' || rec.docId !== docId || !rec.items?.length) continue;
          applyMarkers(rec.items);
          await invoke('aieb_outbox_ack', { id: rec.id });
        }
        const list = await invoke<Proposal[]>('aieb_proposals_list');
        if (!stop) setProposals(list);
      } catch {
        /* export folder unavailable: nothing to poll */
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [docId, applyMarkers]);

  const resolveProposal = useCallback(
    async (p: Proposal, approve: boolean) => {
      setBusy(true);
      try {
        if (approve) {
          const res = await transfer(p.items, p.docId || docId, p.docTitle || docTitle);
          await invoke('aieb_proposal_resolve', { id: p.id, approve: true });
          if (res.status === 'delivered' && (!p.docId || p.docId === docId)) applyMarkers(p.items);
          setMessage(res.message);
        } else {
          await invoke('aieb_proposal_resolve', { id: p.id, approve: false });
          setMessage('AI 제안을 거절했습니다.');
        }
        setProposals((cur) => cur.filter((x) => x.id !== p.id));
      } catch (e) {
        setMessage(`처리 실패: ${String(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [transfer, docId, docTitle, applyMarkers],
  );

  return (
    <div
      data-testid='todo-transfer-bar'
      className='mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-600/25 bg-emerald-500/5 px-3 py-2 text-xs'
    >
      <button
        type='button'
        className='btn btn-xs btn-outline btn-success'
        disabled={busy || items.length === 0}
        onClick={() => void handleTransfer()}
        title='드래그로 선택한 줄을 For AI TODO 노트에 기록하고, 성공하면 ✅TODO로 표시합니다.'
      >
        📌 선택 → For AI TODO ({items.length})
      </button>
      <button
        type='button'
        className='btn btn-xs btn-outline btn-error'
        disabled={busy || movedCount === 0}
        onClick={handleRemove}
        title='✅TODO로 표시된(초록색) 줄을 한 번에 삭제합니다.'
      >
        🧹 ✅TODO 줄 삭제 ({movedCount})
      </button>
      {proposals.length > 0 && (
        <button
          type='button'
          className='btn btn-xs btn-warning'
          onClick={() => setProposalsOpen((v) => !v)}
        >
          🤖 AI 제안 {proposals.length}건
        </button>
      )}
      {message && <span className='opacity-70'>{message}</span>}
      {proposalsOpen && proposals.length > 0 && (
        <div className='basis-full space-y-2 pt-1'>
          {proposals.map((p) => (
            <div key={p.id} className='rounded-md border border-warning/40 bg-base-100/60 p-2'>
              <div className='font-semibold'>{p.docTitle || '무제'}에서 AI가 제안한 TODO</div>
              {p.reason && <div className='opacity-60'>{p.reason}</div>}
              <ul className='my-1 list-disc pl-5'>
                {p.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
              <div className='flex gap-2'>
                <button
                  type='button'
                  className='btn btn-xs btn-success'
                  disabled={busy}
                  onClick={() => void resolveProposal(p, true)}
                >
                  승인 · For AI에 기록
                </button>
                <button
                  type='button'
                  className='btn btn-xs btn-ghost'
                  disabled={busy}
                  onClick={() => void resolveProposal(p, false)}
                >
                  거절
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TodoTransferBar;

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { openUrlIn3F } from '@/services/chat/onlyChatService';
import {
  buildFormattedPublishPreview,
  executeSafePublish,
  loadPublishAutomationRule,
  loadSafePublishRecords,
  PUBLISH_DESTINATIONS,
  type PublishAutomationRule,
  type PublishDestination,
  probe3FConnectionState,
  probeSecomContractState,
  type SafePublishRecord,
  type SecomContractState,
  savePublishAutomationRule,
  stopPublishAutomationRule,
  type ThreeFConnectionState,
} from '@/services/publish/publishingWorkflow';

export interface PublishStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  doc: {
    id: string;
    title: string;
    subtitle?: string;
    body: string;
  };
}

export default function PublishStudioModal({ isOpen, onClose, doc }: PublishStudioModalProps) {
  const [destination, setDestination] = useState<PublishDestination>('draft_sandbox');
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null);
  const confirmationKey = JSON.stringify([destination, doc.id, doc.title, doc.subtitle, doc.body]);
  const confirmed = confirmedFor === confirmationKey;
  const setConfirmed = (value: boolean) => setConfirmedFor(value ? confirmationKey : null);
  const [customUrl, setCustomUrl] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [threeFState, setThreeFState] = useState<ThreeFConnectionState | null>(null);
  const [secomState, setSecomState] = useState<SecomContractState | null>(null);
  const [automationRule, setAutomationRule] = useState<PublishAutomationRule>(() =>
    loadPublishAutomationRule(),
  );
  const [records, setRecords] = useState<Record<string, SafePublishRecord>>(() =>
    loadSafePublishRecords(),
  );
  const [lastResult, setLastResult] = useState<{
    record: SafePublishRecord;
    isIdempotentHit: boolean;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const preview = useMemo(
    () => buildFormattedPublishPreview(doc, destination),
    [doc, destination],
  );

  const activeDestMeta = useMemo(
    () => PUBLISH_DESTINATIONS.find((d) => d.id === destination) ?? PUBLISH_DESTINATIONS[0]!,
    [destination],
  );

  const existingRecord = records[`${doc.id}:${destination}`];

  const refreshConnections = useCallback(async () => {
    setIsProbing(true);
    try {
      const [threeF, secom] = await Promise.all([
        probe3FConnectionState(),
        probeSecomContractState(),
      ]);
      setThreeFState(threeF);
      setSecomState(secom);
    } finally {
      setIsProbing(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmed(false);
    setAutomationRule(loadPublishAutomationRule());
    setRecords(loadSafePublishRecords());
    void refreshConnections();
  }, [isOpen, refreshConnections]);

  useEffect(() => {
    setConfirmed(false);
  }, [destination, doc.id, doc.title, doc.subtitle, doc.body]);

  if (!isOpen) return null;

  const autoDraftPermitted = automationRule.enabled && automationRule.scope === 'draft_only';
  const canSubmit =
    !isPublishing && (!activeDestMeta.isExternal || confirmed || autoDraftPermitted);

  const handlePublish = async () => {
    setIsPublishing(true);
    try {
      const res = await executeSafePublish({
        doc,
        destination,
        confirmed,
        targetUrl: customUrl.trim() || undefined,
        automationRule,
      });
      setRecords(res.records);
      setLastResult({ record: res.record, isIdempotentHit: res.isIdempotentHit });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleToggleScopedRule = () => {
    const next = automationRule.enabled
      ? stopPublishAutomationRule()
      : savePublishAutomationRule({
          enabled: true,
          scope: 'draft_only',
          stoppedAt: null,
        });
    setAutomationRule(next);
  };

  const handleStopAutomation = () => {
    setAutomationRule(stopPublishAutomationRule());
    setConfirmed(false);
  };

  const displayRecord = lastResult?.record ?? existingRecord ?? null;

  return (
    <div
      className='fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4'
      role='dialog'
      aria-modal='true'
      aria-label='안전 발행 스튜디오'
    >
      <div className='flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-base-300 bg-base-100 shadow-2xl'>
        <div className='flex items-center justify-between border-b border-base-300 px-5 py-3.5'>
          <div>
            <h2 className='text-base font-bold'>📤 안전 발행 · 서비스 연동 스튜디오</h2>
            <p className='text-xs opacity-70'>
              기본값은 테스트/초안 샌드박스입니다. 외부 전송 전 서식 미리보기와 명시적 확인을 거칩니다.
            </p>
          </div>
          <button type='button' className='btn btn-sm btn-ghost' onClick={onClose} aria-label='닫기'>
            ✕
          </button>
        </div>

        <div className='flex-1 space-y-4 overflow-y-auto p-5 text-xs'>
          {/* Truthful Connection State */}
          <div className='rounded-xl border border-base-300 bg-base-200/50 p-3'>
            <div className='mb-2 flex items-center justify-between'>
              <strong className='text-xs font-bold'>🔌 연동 상태 (실시간 로컬 확인)</strong>
              <button
                type='button'
                className='btn btn-xs btn-ghost'
                disabled={isProbing}
                onClick={() => void refreshConnections()}
              >
                {isProbing ? '확인 중...' : '↻ 상태 새로고침'}
              </button>
            </div>
            <div className='grid gap-2 sm:grid-cols-2'>
              <div className='rounded-lg border border-base-300 bg-base-100 p-2.5'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='font-semibold'>Only Chat 3F Browser</span>
                  <span
                    data-testid='threef-connection-badge'
                    className={`badge badge-xs ${
                      threeFState?.connected ? 'badge-success' : 'badge-warning'
                    }`}
                  >
                    {threeFState?.connected
                      ? '연결됨'
                      : threeFState?.state === 'credentials_missing'
                        ? '브리지 키 없음'
                        : threeFState?.state === 'not_installed'
                          ? '미설치'
                          : '미연결'}
                  </span>
                </div>
                <p className='mt-1 opacity-75'>{threeFState?.message ?? '상태 확인 중...'}</p>
              </div>

              <div className='rounded-lg border border-base-300 bg-base-100 p-2.5'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='font-semibold'>Secom Career Desk</span>
                  <span
                    data-testid='secom-connection-badge'
                    className={`badge badge-xs ${
                      secomState?.contractApproved ? 'badge-info' : 'badge-ghost'
                    }`}
                  >
                    {secomState?.contractApproved
                      ? '계약 준비됨'
                      : secomState?.state === 'contract_pending'
                        ? '계약 대기 중'
                        : '미연결'}
                  </span>
                </div>
                <p className='mt-1 opacity-75'>{secomState?.message ?? '상태 확인 중...'}</p>
              </div>
            </div>
          </div>

          {/* Scoped Automation Rule & Visible Stop Control */}
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-base-300 bg-base-200/40 px-3 py-2'>
            <div>
              <span className='font-semibold'>🛡 자동화 범위 제어: </span>
              <span data-testid='automation-rule-status'>
                {autoDraftPermitted
                  ? '초안 전용 자동 허용 활성 (외부 초안 주입 시 확인 생략)'
                  : '수동 확인 필수 (외부 발행 전 매번 확인)'}
              </span>
            </div>
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                className='btn btn-xs btn-outline'
                onClick={handleToggleScopedRule}
              >
                {autoDraftPermitted ? '수동 확인으로 전환' : '초안 전용 규칙 켜기'}
              </button>
              {autoDraftPermitted && (
                <button
                  type='button'
                  className='btn btn-xs btn-error'
                  onClick={handleStopAutomation}
                >
                  ⏹ 자동화 중지
                </button>
              )}
            </div>
          </div>

          {/* Destination Selection */}
          <div>
            <label htmlFor='publish-destination-select' className='mb-1 block font-bold'>
              🎯 발행 대상 (기본: 테스트/초안 샌드박스)
            </label>
            <select
              id='publish-destination-select'
              className='select select-bordered select-sm w-full'
              value={destination}
              onChange={(e) => setDestination(e.target.value as PublishDestination)}
            >
              {PUBLISH_DESTINATIONS.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.label}
                </option>
              ))}
            </select>
            <p className='mt-1 opacity-75'>{activeDestMeta.description}</p>
          </div>

          {activeDestMeta.isExternal && destination !== 'secom_desk' && (
            <div>
              <label htmlFor='publish-target-url' className='mb-1 block font-semibold'>
                대상 에디터 URL (선택, 비우면 기본 글쓰기 주소 사용)
              </label>
              <input
                id='publish-target-url'
                type='url'
                className='input input-bordered input-sm w-full'
                placeholder='https://...'
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
              />
            </div>
          )}

          {/* Formatted Preview */}
          <div className='rounded-xl border border-base-300 bg-base-200/30 p-3'>
            <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
              <strong className='font-bold'>📄 서식 미리보기</strong>
              <span className='opacity-75'>
                공백 제외 {preview.charCount}자 · {preview.wordCount}단어 · 이미지 {preview.imageCount}장 · 키{' '}
                <code className='rounded bg-base-300 px-1'>{preview.idempotencyKey}</code>
              </span>
            </div>
            <div className='rounded-lg border border-base-300 bg-base-100 p-3'>
              <div className='text-sm font-bold'>{preview.title}</div>
              {preview.subtitle && <div className='mt-0.5 text-xs opacity-70'>{preview.subtitle}</div>}
              <pre className='mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed opacity-90'>
                {preview.formattedBody || '(본문이 비어 있습니다)'}
              </pre>
            </div>
          </div>

          {/* Explicit Confirmation */}
          {activeDestMeta.isExternal && !autoDraftPermitted && (
            <label className='flex cursor-pointer items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3'>
              <input
                type='checkbox'
                className='checkbox checkbox-warning checkbox-xs mt-0.5'
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                <strong>외부 전송 명시적 확인:</strong> 위 미리보기 내용을{' '}
                <strong>{activeDestMeta.label}</strong> 대상으로 전달하는 것에 동의합니다. (자격
                증명은 소유 앱에만 보관되며 이 앱에 복사되지 않습니다.)
              </span>
            </label>
          )}

          {/* Result & Canonical Post URL */}
          {displayRecord && (
            <div
              data-testid='publish-result-card'
              className='rounded-xl border border-base-300 bg-base-200/40 p-3'
            >
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div className='flex items-center gap-2'>
                  <span className='badge badge-sm badge-primary'>{displayRecord.status}</span>
                  {lastResult?.isIdempotentHit && (
                    <span className='badge badge-sm badge-ghost'>멱등 재시도 확인됨</span>
                  )}
                </div>
                <span className='opacity-60'>{displayRecord.updatedAt}</span>
              </div>
              <p className='mt-1.5 font-medium'>{displayRecord.message}</p>
              {displayRecord.canonicalUrl && (
                <div className='mt-2 flex flex-wrap items-center gap-2'>
                  <span className='font-semibold'>Canonical URL:</span>
                  <code
                    data-testid='canonical-post-url'
                    className='max-w-md truncate rounded bg-base-100 px-1.5 py-0.5'
                  >
                    {displayRecord.canonicalUrl}
                  </code>
                  <button
                    type='button'
                    className='btn btn-xs btn-ghost'
                    onClick={() => {
                      void navigator.clipboard?.writeText(displayRecord.canonicalUrl);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1500);
                    }}
                  >
                    {copiedUrl ? '✓ 복사됨' : '복사'}
                  </button>
                  {displayRecord.canonicalUrl.startsWith('http') && (
                    <button
                      type='button'
                      className='btn btn-xs btn-outline'
                      onClick={() => void openUrlIn3F(displayRecord.canonicalUrl, displayRecord.tabId)}
                    >
                      ↗ 3F에서 열기
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className='flex items-center justify-between border-t border-base-300 px-5 py-3'>
          <span className='text-[11px] opacity-65'>
            보안: Focus Fense · Only Chat · Secom 비밀 키는 이 앱에 저장되지 않습니다.
          </span>
          <div className='flex items-center gap-2'>
            <button type='button' className='btn btn-sm btn-ghost' onClick={onClose}>
              닫기
            </button>
            <button
              type='button'
              className='btn btn-sm btn-primary'
              disabled={!canSubmit}
              onClick={() => void handlePublish()}
            >
              {isPublishing
                ? '처리 중...'
                : displayRecord && displayRecord.idempotencyKey === preview.idempotencyKey
                  ? '↻ 안전 재시도'
                  : activeDestMeta.isExternal
                    ? '확인 후 전달'
                    : '🧪 초안 저장 · 검증'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

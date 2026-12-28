'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { isTauriAppPlatform } from '@/services/environment';
import {
  aiRouterProxy,
  getAiSetupStatus,
  installOrSetupAiApp,
  type AiSetupStatus,
} from '@/services/chat/onlyChatService';

export const ONBOARDING_STORAGE_KEY = 'aieb-onboarding-completed-v1';

interface AppOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAiPanel?: () => void;
}

async function openExternalUrl(url: string): Promise<void> {
  if (isTauriAppPlatform()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Fallback
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function AppOnboardingModal({
  isOpen,
  onClose,
  onOpenAiPanel,
}: AppOnboardingModalProps) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [aiStatus, setAiStatus] = useState<AiSetupStatus | null>(null);
  const [checkingAi, setCheckingAi] = useState(false);
  const [installingAi, setInstallingAi] = useState(false);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);

  const refreshAiStatus = useCallback(async () => {
    setCheckingAi(true);
    try {
      const st = await getAiSetupStatus();
      setAiStatus(st);
    } finally {
      setCheckingAi(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setSetupMessage(null);
    void refreshAiStatus();
  }, [isOpen, refreshAiStatus]);

  if (!isOpen) return null;

  const completeAndClose = () => {
    try {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    onClose();
  };

  const handleInstallAndSetupAi = async () => {
    setInstallingAi(true);
    setSetupMessage('AI를 위한 앱(AI Account Router)을 확인하고 자동 설치·실행 중입니다...');
    try {
      const res = await installOrSetupAiApp();
      setSetupMessage(res.message);
      await refreshAiStatus();
      if (!res.ok && res.downloadPageUrl) {
        await openExternalUrl(res.downloadPageUrl);
      }
    } catch (err: unknown) {
      setSetupMessage(
        `AI 앱 자동 설정 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      );
    } finally {
      setInstallingAi(false);
    }
  };

  const handleStartOAuth = async (provider: 'codex' | 'antigravity') => {
    setSetupMessage(
      `${provider === 'codex' ? 'ChatGPT' : 'Gemini / Antigravity'} 로그인 창을 여는 중...`,
    );
    try {
      const data = await aiRouterProxy<{ url?: string }>(
        'POST',
        `/api/v1/providers/oauth/${provider}/start`,
        {},
      );
      if (data?.url) {
        await openExternalUrl(data.url);
        setSetupMessage('브라우저에서 로그인을 완료하면 자동으로 연결됩니다.');
      } else {
        setSetupMessage('로그인 창을 확인해 주세요.');
      }
      setTimeout(() => void refreshAiStatus(), 4000);
    } catch (err: unknown) {
      setSetupMessage(
        `로그인 시작 실패: ${err instanceof Error ? err.message : 'AI 앱 연결 상태를 확인해 주세요.'}`,
      );
    }
  };

  const steps = [
    { title: '앱 소개 & 의도', badge: '1 / 3' },
    { title: 'AI 앱 자동 셋업', badge: '2 / 3' },
    { title: '글 발행 & 시작하기', badge: '3 / 3' },
  ];

  return (
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby='aieb-onboarding-title'
      className='fixed inset-0 z-[1050] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm'
    >
      <div className='w-full max-w-2xl rounded-2xl border border-[#d4884e]/35 bg-[#181512] text-[#f5efe6] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]'>
        {/* Header */}
        <div className='flex items-center justify-between border-b border-[#d4884e]/25 bg-[#211c17] px-6 py-4'>
          <div>
            <p className='text-[11px] font-bold uppercase tracking-widest text-[#d4884e]'>
              AI EDUCATIONAL BOOK · WELCOME GUIDE ({steps[step]?.badge})
            </p>
            <h2 id='aieb-onboarding-title' className='text-lg font-bold mt-0.5 text-[#f5efe6]'>
              {step === 0 && '생각을 한 권의 책으로 엮는 로컬 집필 스튜디오'}
              {step === 1 && '클릭 한 번으로 AI 앱 설치 및 계정 연결하기'}
              {step === 2 && '브런치·네이버 블로그 발행과 안전 백업'}
            </h2>
          </div>
          <button
            type='button'
            onClick={completeAndClose}
            className='btn btn-xs btn-ghost text-[#bfaea0] hover:text-[#f5efe6]'
          >
            건너뛰기 ✕
          </button>
        </div>

        {/* Step Indicator */}
        <div className='grid grid-cols-3 gap-1.5 px-6 pt-4'>
          {steps.map((s, idx) => (
            <button
              key={s.title}
              type='button'
              onClick={() => setStep(idx as 0 | 1 | 2)}
              className={`rounded-lg px-3 py-1.5 text-left text-xs transition border ${
                step === idx
                  ? 'border-[#d4884e] bg-[#d4884e]/20 text-[#f5efe6] font-bold'
                  : 'border-[#d4884e]/15 bg-[#211c17]/60 text-[#bfaea0] hover:border-[#d4884e]/40'
              }`}
            >
              <span className='mr-1.5 text-[#d4884e]'>{idx + 1}.</span>
              <span>{s.title}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className='flex-1 overflow-y-auto px-6 py-5 space-y-4 text-sm'>
          {step === 0 && (
            <div className='space-y-4'>
              <p className='text-[#f5efe6]/90 leading-relaxed'>
                <strong>AI Educational Book</strong>은 아이디어를 메모에서 끝내지 않고{' '}
                <strong>읽기 → 집필 → AI 다듬기 → 블로그·전자책 출간</strong>까지 한 곳에서 끝낼 수 있도록 설계된 로컬 우선(Local-First) 스튜디오입니다.
              </p>
              <div className='grid gap-3 md:grid-cols-2 text-xs'>
                <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-3.5 space-y-1'>
                  <div className='font-bold text-[#d4884e]'>✍️ 집필실 & 안전 복구</div>
                  <p className='text-[#bfaea0] leading-relaxed'>
                    노션 스타일 서식, 이미지 붙여넣기, Ctrl+Z 실행 취소와 비정상 종료 자동 복구로 원고를 안전하게 지킵니다.
                  </p>
                </div>
                <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-3.5 space-y-1'>
                  <div className='font-bold text-[#d4884e]'>✦ 내 계정으로 쓰는 AI 코치</div>
                  <p className='text-[#bfaea0] leading-relaxed'>
                    별도 API 과금 없이 이미 쓰시는 ChatGPT·Gemini 계정을 AI Router로 연결해 윤문과 피드백을 받습니다.
                  </p>
                </div>
                <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-3.5 space-y-1'>
                  <div className='font-bold text-[#d4884e]'>📚 전자책 서재</div>
                  <p className='text-[#bfaea0] leading-relaxed'>
                    EPUB·PDF 책을 읽고 메모를 남기며, 집필한 원고를 바로 책처럼 미리보고 내보낼 수 있습니다.
                  </p>
                </div>
                <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-3.5 space-y-1'>
                  <div className='font-bold text-[#d4884e]'>☕ 원클릭 블로그 발행</div>
                  <p className='text-[#bfaea0] leading-relaxed'>
                    3F 브라우저와 연동해 브런치·네이버·벨로그에 서식과 이미지를 그대로 채우고 수정 시 덮어쓰기까지 지원합니다.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className='space-y-4'>
              <p className='text-[#f5efe6]/90 leading-relaxed text-xs sm:text-sm'>
                AI 기능을 쓰려면 별도로 사이트를 찾아다닐 필요 없이 아래 버튼으로 <strong>AI를 위한 앱(AI Account Router)</strong>을 자동 설치·실행한 뒤, 사용 중인 ChatGPT 또는 Gemini 계정을 연결하면 됩니다.
              </p>

              <div className='rounded-xl border border-[#d4884e]/30 bg-[#211c17] p-4 space-y-3'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <div className='flex items-center gap-2 text-xs'>
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        aiStatus?.routerRunning ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                    <span className='font-bold'>
                      {checkingAi
                        ? 'AI 앱 연결 상태 확인 중...'
                        : aiStatus?.routerRunning
                          ? `AI Account Router 연결됨${aiStatus.routerVersion ? ` (v${aiStatus.routerVersion})` : ''} · 활성 계정 ${aiStatus.readyAccountsCount}개`
                          : aiStatus?.routerInstalled
                            ? 'AI Account Router가 설치되어 있습니다 (실행 대기 중)'
                            : 'AI 앱이 아직 설치되지 않았습니다'}
                    </span>
                  </div>
                  <button
                    type='button'
                    onClick={() => void refreshAiStatus()}
                    disabled={checkingAi}
                    className='text-[11px] underline text-[#d4884e] hover:text-[#f5efe6]'
                  >
                    상태 새로고침
                  </button>
                </div>

                {!aiStatus?.routerRunning && (
                  <button
                    type='button'
                    disabled={installingAi}
                    onClick={() => void handleInstallAndSetupAi()}
                    className='btn btn-sm w-full rounded-xl bg-[#d4884e] hover:bg-[#e0985e] text-[#181512] font-bold border-none'
                  >
                    {installingAi
                      ? 'AI 앱 자동 설치 및 연결 중...'
                      : '⬇️ AI를 위한 앱 다운 받기 · 자동 셋업'}
                  </button>
                )}

                <div className='flex flex-wrap gap-2 pt-1'>
                  <button
                    type='button'
                    onClick={() => void handleStartOAuth('codex')}
                    className='btn btn-xs rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white border-none'
                  >
                    💬 ChatGPT 로그인 연결
                  </button>
                  <button
                    type='button'
                    onClick={() => void handleStartOAuth('antigravity')}
                    className='btn btn-xs rounded-lg bg-sky-600 hover:bg-sky-500 text-white border-none'
                  >
                    ✦ Gemini / Antigravity 로그인 연결
                  </button>
                </div>

                {setupMessage && (
                  <p role='status' className='text-xs text-emerald-300 pt-1'>
                    ℹ️ {setupMessage}
                  </p>
                )}
              </div>

              <p className='text-[11px] text-[#bfaea0]'>
                💡 AI 계정을 당장 연결하지 않아도 글쓰기, 이미지 삽입, 서재, 블로그 발행 기능은 모두 바로 사용할 수 있습니다.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className='space-y-4'>
              <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-4 space-y-2.5 text-xs'>
                <div className='font-bold text-[#d4884e] text-sm'>1) 현재 보고 있는 글 바로 발행 & 덮어쓰기</div>
                <p className='text-[#bfaea0] leading-relaxed'>
                  상단 <strong>📤 발행·공유</strong> 메뉴에서 브런치스토리·네이버 블로그·벨로그·기타 URL을 누르면 3F 브라우저가 열리고, 로그인 완료 시 제목·서식·이미지가 자동으로 채워집니다. 같은 노트에서 수정 후 다시 누르면 기존 글 위에 그대로 덮어쓰기됩니다.
                </p>
              </div>
              <div className='rounded-xl border border-[#d4884e]/25 bg-[#211c17] p-4 space-y-2.5 text-xs'>
                <div className='font-bold text-[#d4884e] text-sm'>2) 우측 상단 AI 버튼 & 구글 드라이브 백업</div>
                <p className='text-[#bfaea0] leading-relaxed'>
                  집필 중 막힐 때는 우측 상단 <strong>AI</strong> 버튼을 눌러 윤문과 피드백을 받고, <strong>☁️ Google Drive 동기화</strong>로 여러 기기에서 원고를 안전하게 이어 쓸 수 있습니다.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className='flex items-center justify-between border-t border-[#d4884e]/25 bg-[#211c17] px-6 py-3.5 text-xs'>
          <div className='flex items-center gap-2'>
            {step > 0 && (
              <button
                type='button'
                onClick={() => setStep((s) => (s > 0 ? ((s - 1) as 0 | 1 | 2) : 0))}
                className='btn btn-xs btn-outline border-[#d4884e]/40 text-[#f5efe6]'
              >
                ← 이전
              </button>
            )}
          </div>
          <div className='flex items-center gap-2'>
            {step < 2 ? (
              <button
                type='button'
                onClick={() => setStep((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : 2))}
                className='btn btn-sm bg-[#d4884e] hover:bg-[#e0985e] text-[#181512] font-bold border-none'
              >
                다음 →
              </button>
            ) : (
              <>
                {onOpenAiPanel && (
                  <button
                    type='button'
                    onClick={() => {
                      completeAndClose();
                      onOpenAiPanel();
                    }}
                    className='btn btn-sm btn-outline border-[#d4884e]/50 text-[#f5efe6]'
                  >
                    AI 패널 열기
                  </button>
                )}
                <button
                  type='button'
                  onClick={completeAndClose}
                  className='btn btn-sm bg-[#d4884e] hover:bg-[#e0985e] text-[#181512] font-bold border-none'
                >
                  집필 시작하기 ✓
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

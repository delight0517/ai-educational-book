import React, { useState, useEffect, useCallback } from 'react';
import {
  AiSparkleIcon,
  SettingsGearIcon,
} from '@/components/icons/CustomWriterIcons';
import { isTauriAppPlatform } from '@/services/environment';
import {
  type AccountChainEntry,
  type AccountChainResponse,
  aiRouterProxy,
  installOrSetupAiApp,
  isAccountChainEntryUsable,
} from '@/services/chat/onlyChatService';

interface AccountStatus {
  id: string;
  name: string;
  provider: string;
  availability: string;
  model?: string;
  email?: string;
  rank?: number;
  enabled?: boolean;
  remainingPercent?: number | null;
  usageState?: string | null;
  quotaErrorCode?: string | null;
}

interface RouterStatus {
  connected: boolean;
  service: string;
  packageVersion?: string;
  endpoint?: string;
  accounts: AccountStatus[];
}

interface AiRouterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAccount?: (accountId: string) => void;
  onStatusChange?: (connected: boolean) => void;
}

const ROUTER_BASE = 'http://127.0.0.1:18880';

async function openExternalUrl(url: string): Promise<void> {
  if (isTauriAppPlatform()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // Fallback to window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function AiRouterModal({ isOpen, onClose, onStatusChange }: AiRouterModalProps) {
  const [status, setStatus] = useState<RouterStatus>({
    connected: false,
    service: 'AI Account Router',
    accounts: [],
  });
  const [loading, setLoading] = useState(false);
  const [installingApp, setInstallingApp] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const fetchRouterStatus = useCallback(async () => {
    setLoading(true);
    try {
      const discData = await aiRouterProxy<{
        service?: string;
        packageVersion?: string;
        endpoint?: string;
      }>('GET', '/api/v1/discovery');

      let accounts: AccountStatus[] = [];
      try {
        const [provData, chainData] = await Promise.all([
          aiRouterProxy<{ accounts?: AccountStatus[] }>('GET', '/api/v1/providers/status').catch(
            () => ({ accounts: [] as AccountStatus[] }),
          ),
          aiRouterProxy<AccountChainResponse>('GET', '/api/v1/account-chain').catch(() => null),
        ]);

        const provMap = new Map<string, AccountStatus>();
        for (const acc of provData.accounts || []) {
          provMap.set(acc.id, acc);
        }

        if (chainData && Array.isArray(chainData.accounts) && chainData.accounts.length > 0) {
          accounts = [...chainData.accounts]
            .sort((a: AccountChainEntry, b: AccountChainEntry) => (a.rank ?? 999) - (b.rank ?? 999))
            .map((entry: AccountChainEntry) => {
              const prov = provMap.get(entry.id);
              return {
                id: entry.id,
                name: entry.name || prov?.name || entry.id,
                provider: entry.provider || prov?.provider || 'unknown',
                availability: entry.availability || prov?.availability || 'unknown',
                model: entry.model || prov?.model,
                email: prov?.email,
                rank: entry.rank,
                enabled: entry.enabled,
                remainingPercent: entry.remainingPercent ?? null,
                usageState: entry.usageState ?? null,
                quotaErrorCode: entry.quotaErrorCode ?? null,
              };
            });
        } else {
          accounts = provData.accounts || [];
        }
      } catch {
        accounts = [];
      }

      setStatus({
        connected: true,
        service: discData.service || 'AI Account Router',
        packageVersion: discData.packageVersion,
        endpoint: discData.endpoint,
        accounts,
      });
      onStatusChange?.(true);
    } catch (e: unknown) {
      console.warn('AI Router fetch failed:', e);
      setStatus({
        connected: false,
        service: 'AI Account Router (오프라인)',
        accounts: [],
      });
      onStatusChange?.(false);
    } finally {
      setLoading(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    if (isOpen) {
      void fetchRouterStatus();
    }
  }, [isOpen, fetchRouterStatus]);

  if (!isOpen) return null;

  const handleAutoInstallAiApp = async () => {
    setInstallingApp(true);
    setActionMessage('AI를 위한 앱(AI Account Router)을 확인하고 자동 설치·연결하는 중입니다...');
    try {
      const res = await installOrSetupAiApp();
      setActionMessage(res.message);
      if (res.ok && res.running) {
        await fetchRouterStatus();
      } else if (res.downloadPageUrl) {
        await openExternalUrl(res.downloadPageUrl);
      }
    } catch (err: unknown) {
      setActionMessage(
        `AI 앱 자동 설치 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
      );
    } finally {
      setInstallingApp(false);
    }
  };

  const handleStartOAuth = async (provider: 'codex' | 'antigravity') => {
    setActionMessage(`${provider === 'codex' ? 'ChatGPT' : 'Antigravity'} 로그인 창을 여는 중…`);
    try {
      const data = await aiRouterProxy<{ url?: string }>(
        'POST',
        `/api/v1/providers/oauth/${provider}/start`,
        {},
      );
      if (data?.url) {
        await openExternalUrl(data.url);
        setActionMessage('브라우저에서 로그인을 완료해 주세요.');
      } else {
        setActionMessage('로그인 세션이 시작되었습니다. 창을 확인해 주세요.');
      }
      setTimeout(() => void fetchRouterStatus(), 4000);
    } catch (err: unknown) {
      setActionMessage(
        `로그인 시작 실패: ${err instanceof Error ? err.message : '네트워크 오류'}`,
      );
    }
  };

  const handleOpenDashboard = () => {
    void openExternalUrl(ROUTER_BASE);
  };

  const readyAccounts = status.accounts.filter((a) => {
    if (a.rank !== undefined) {
      return isAccountChainEntryUsable({
        id: a.id,
        rank: a.rank,
        enabled: a.enabled ?? true,
        provider: a.provider,
        model: a.model || 'auto',
        remainingPercent: a.remainingPercent ?? null,
        usageState: a.usageState ?? null,
        quotaErrorCode: a.quotaErrorCode ?? null,
        availability: a.availability,
      }).usable;
    }
    return a.availability === 'ready' || a.availability === 'available';
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-router-modal-title"
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in"
    >
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-sky-400/40 bg-[#081826] text-slate-100 shadow-[0_12px_45px_rgba(14,165,233,0.3)] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sky-500/20 px-6 py-4 bg-sky-950/40">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-sky-900/60 border border-sky-400/40 text-sky-300">
              <AiSparkleIcon size={18} color="#38bdf8" className="animate-pulse" />
            </div>
            <div>
              <h2 id="ai-router-modal-title" className="text-base font-bold text-sky-100 flex items-center gap-2">
                AI Account Router 연동 센터
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                    status.connected
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                      : 'bg-amber-500/20 text-amber-300 border-amber-400/30'
                  }`}
                >
                  {status.connected
                    ? `온라인 연결됨${status.packageVersion ? ` v${status.packageVersion}` : ''}`
                    : '라우터 오프라인'}
                </span>
              </h2>
              <p className="text-xs text-sky-300/70 mt-0.5">
                앱 자체에서 로그인하고 ChatGPT, Gemini, Antigravity 계정을 자동 연동합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1 text-sky-400/70 hover:text-white rounded-lg hover:bg-sky-900/50 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Action Status Notification */}
        {actionMessage && (
          <div className="px-6 py-2 bg-sky-500/15 border-b border-sky-400/20 text-xs text-sky-200 flex items-center justify-between animate-fade-in">
            <span>ℹ️ {actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-sky-300 hover:text-white text-[11px] shrink-0 ml-2"
            >
              닫기
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* 1-Click Auto Install / Connect Section */}
          {!status.connected && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-amber-200">
                  ⬇️ AI를 위한 앱 자동 설치 및 원클릭 셋업
                </h3>
              </div>
              <p className="text-xs text-amber-100/80 leading-relaxed">
                별도 웹사이트에서 파일을 찾을 필요 없이, 아래 버튼을 누르면 AI Account Router를 자동으로 설치·실행해 바로 연결합니다.
              </p>
              <button
                type="button"
                disabled={installingApp}
                onClick={() => void handleAutoInstallAiApp()}
                className="btn btn-sm w-full rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold border-none cursor-pointer disabled:opacity-60"
              >
                {installingApp ? 'AI 앱 설치 및 연결 중...' : '⚡ AI를 위한 앱 다운 받기 · 자동 셋업'}
              </button>
            </div>
          )}

          {/* Quick Login Section */}
          <div className="rounded-xl border border-sky-400/20 bg-sky-900/20 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <span>⚡ 원클릭 계정 로그인 및 연결</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              사용하실 AI 계정을 연결하면 한도 초과 시 자동으로 사용 가능한 다른 계정으로 매끄럽게 교체되어 집필이 중단되지 않습니다.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleStartOAuth('codex')}
                className="btn btn-sm gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold border-none shadow-md shadow-emerald-950/40 cursor-pointer"
              >
                <span>💬 ChatGPT (OpenAI) 로그인</span>
              </button>
              <button
                type="button"
                onClick={() => void handleStartOAuth('antigravity')}
                className="btn btn-sm gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-semibold border-none shadow-md shadow-sky-950/40 cursor-pointer"
              >
                <span>✦ Antigravity / Gemini 로그인</span>
              </button>
            </div>
          </div>

          {/* Connected Accounts List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <span>📚 연결된 AI 계정 목록 ({readyAccounts.length}개 활성)</span>
              </h3>
              <button
                type="button"
                onClick={() => void fetchRouterStatus()}
                disabled={loading}
                className="text-[11px] text-sky-400 hover:text-sky-200 underline cursor-pointer"
              >
                {loading ? '새로고침 중…' : '상태 새로고침'}
              </button>
            </div>

            {status.accounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sky-400/20 p-6 text-center text-xs text-sky-300/60">
                {status.connected
                  ? '아직 연결된 계정이 없습니다. 위 버튼으로 ChatGPT 또는 Gemini 계정을 연결해 보세요.'
                  : '연결된 계정이 없거나 라우터와 통신 중입니다.'}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {status.accounts.map((acc) => {
                  const usability =
                    acc.rank !== undefined
                      ? isAccountChainEntryUsable({
                          id: acc.id,
                          rank: acc.rank,
                          enabled: acc.enabled ?? true,
                          provider: acc.provider,
                          model: acc.model || 'auto',
                          remainingPercent: acc.remainingPercent ?? null,
                          usageState: acc.usageState ?? null,
                          quotaErrorCode: acc.quotaErrorCode ?? null,
                          availability: acc.availability,
                        })
                      : {
                          usable: acc.availability === 'ready' || acc.availability === 'available',
                          reason: acc.availability,
                        };
                  const isReady = usability.usable;
                  const statusText = isReady
                    ? acc.remainingPercent !== undefined && acc.remainingPercent !== null
                      ? `사용 가능 · ${acc.remainingPercent}%`
                      : '사용 가능 · 할당량 미보고'
                    : usability.reason === 'authentication_required' ||
                        usability.reason === 'auth_required'
                      ? '인증 필요'
                      : usability.reason === 'refresh_failed' || usability.reason === 'unavailable'
                        ? '연결/할당량 오류'
                        : '대기 / 한도 초과';
                  return (
                    <div
                      key={acc.id}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs transition-colors ${
                        isReady
                          ? 'border-sky-400/30 bg-[#0c2338]/60 hover:bg-[#0c2338]'
                          : 'border-slate-800 bg-slate-900/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                            isReady ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                          }`}
                        />
                        <div className="min-w-0 truncate">
                          <p className="font-semibold text-slate-100 truncate">
                            {acc.rank !== undefined ? `#${acc.rank} ` : ''}
                            {acc.name}
                          </p>
                          <p className="text-[11px] text-sky-300/60 truncate">
                            {acc.provider} · {acc.model || 'auto'}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-md font-medium shrink-0 ${
                          isReady
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                            : 'bg-slate-700/40 text-slate-400'
                        }`}
                      >
                        {statusText}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-sky-500/20 px-6 py-3.5 bg-sky-950/30 text-xs">
          <button
            type="button"
            onClick={handleOpenDashboard}
            className="flex items-center gap-1.5 text-sky-300 hover:text-white transition-colors cursor-pointer"
          >
            <SettingsGearIcon size={14} />
            <span>AI Router 전체 대시보드 열기</span>
            <span className="text-[10px] opacity-60">➔</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold transition-all cursor-pointer"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener';
import {
  chooseViaPresetFolder,
  getViaPresetFolder,
  importViaPreset,
  listViaPresets,
  type ViaPresetSummary,
} from '@/services/steno/ploverService';

const VIA_URL = 'https://usevia.app/';

export default function ViaPresetManager() {
  const [folder, setFolder] = useState<string | null>(null);
  const [presets, setPresets] = useState<ViaPresetSummary[]>([]);
  const [presetName, setPresetName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const linkedFolder = await getViaPresetFolder();
      setFolder(linkedFolder);
      setPresets(await listViaPresets());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleChooseFolder = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const selected = await chooseViaPresetFolder();
      if (selected) {
        setFolder(selected);
        setNotice('프리셋 폴더를 연결했습니다. 앱을 다시 열어도 이 경로를 기억합니다.');
        await refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!presetName.trim()) {
      setError('먼저 저장할 프리셋 이름을 입력하세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await importViaPreset(presetName.trim());
      if (saved) {
        setPresetName('');
        setNotice(`“${saved.displayName}” 프리셋을 폴더에 저장했습니다. 기존 파일은 그대로 두었습니다.`);
        await refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (preset: ViaPresetSummary) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await openUrl(VIA_URL);
      await revealItemInDir(preset.filePath);
      setNotice(
        `VIA를 열고 “${preset.displayName}” 파일을 불러오세요. VIA에서 키보드를 선택한 뒤 Configure의 Save + Load에서 Load를 누르면 이 백업을 키보드에 적용할 수 있습니다.`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className='rounded-xl border border-base-300/40 bg-base-100/60 p-3.5 shadow-sm'>
      <div className='mb-2 flex items-start justify-between gap-3'>
        <div>
          <h3 className='text-sm font-bold tracking-tight'>VIA 키맵 백업과 프리셋</h3>
          <p className='mt-1 text-[11px] leading-relaxed opacity-70'>
            VIA 웹 앱을 열고 키보드를 직접 선택한 뒤, 내보낸 키맵을 iCloud 폴더에 이름을 붙여 보관합니다.
          </p>
        </div>
        <button
          type='button'
          className='btn btn-xs btn-ghost'
          onClick={() => void openUrl(VIA_URL).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)))}
        >
          VIA 열기
        </button>
      </div>

      <div className='rounded-lg border border-base-300/40 bg-base-200/30 p-2.5'>
        <div className='text-[10px] font-semibold uppercase tracking-wide opacity-60'>
          연결된 프리셋 폴더
        </div>
        <div className='mt-1 break-all text-[11px] leading-relaxed'>
          {folder ?? '아직 연결된 폴더가 없습니다.'}
        </div>
        <button
          type='button'
          className='btn btn-xs btn-outline mt-2'
          onClick={() => void handleChooseFolder()}
          disabled={busy}
        >
          {folder ? '폴더 바꾸기' : 'iCloud 프리셋 폴더 연결'}
        </button>
      </div>

      <div className='mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]'>
        <label className='form-control'>
          <span className='label-text mb-1 text-[11px]'>내가 알아볼 프리셋 이름</span>
          <input
            className='input input-xs eink-bordered w-full'
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder='예: 한국어 글쓰기'
            maxLength={80}
            disabled={!folder || busy}
          />
        </label>
        <button
          type='button'
          className='btn btn-xs btn-primary self-end'
          onClick={() => void handleImport()}
          disabled={!folder || busy || !presetName.trim()}
        >
          {busy ? '처리 중…' : 'VIA 백업 불러와 이름 붙여 저장'}
        </button>
      </div>

      <p className='mt-2 text-[10px] leading-relaxed opacity-60'>
        먼저 VIA의 Save + Load에서 현재 키맵을 JSON으로 저장하세요. 저장된 JSON을 선택하면 원본은 유지하고 이 폴더에 복사합니다.
      </p>

      <div className='mt-3 border-t border-base-300/40 pt-3'>
        <div className='mb-2 flex items-center justify-between'>
          <h4 className='text-xs font-semibold'>저장된 키맵</h4>
          <button
            type='button'
            className='btn btn-ghost btn-xs'
            onClick={() => void refresh()}
            disabled={loading || busy}
          >
            새로고침
          </button>
        </div>

        {loading ? (
          <p className='text-[11px] opacity-60'>프리셋을 불러오는 중…</p>
        ) : !folder ? (
          <p className='text-[11px] opacity-60'>폴더를 연결하면 저장된 키맵이 여기에 표시됩니다.</p>
        ) : presets.length === 0 ? (
          <p className='text-[11px] opacity-60'>이 폴더에서 VIA 키맵 백업을 찾지 못했습니다. .json 파일도 확인합니다.</p>
        ) : (
          <ul className='space-y-2'>
            {presets.map((preset) => (
              <li
                key={preset.filePath}
                className='flex flex-col gap-2 rounded-lg border border-base-300/40 p-2 sm:flex-row sm:items-center sm:justify-between'
              >
                <div className='min-w-0'>
                  <div className='truncate text-xs font-semibold'>{preset.displayName}</div>
                  <div className='truncate text-[10px] opacity-60'>
                    {preset.keyboardName} · {preset.fileName}
                  </div>
                </div>
                <button
                  type='button'
                  className='btn btn-xs btn-contrast shrink-0'
                  onClick={() => void handleRestore(preset)}
                  disabled={busy}
                >
                  VIA 복원 준비
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {notice && <p className='mt-2 text-[11px] text-success'>{notice}</p>}
      {error && !loading && (
        <p className='mt-2 text-[11px] text-error'>{error}</p>
      )}

      <p className='mt-2 rounded-md border border-base-300/40 p-2 text-[10px] leading-relaxed opacity-70'>
        이 앱은 키맵 백업 파일과 iCloud 폴더 연결을 관리합니다. 실제 키보드 연결과 리셋 후 적용은 VIA 웹 앱에서 직접 진행하세요.
      </p>
    </section>
  );
}

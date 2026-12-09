import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

type TaskbarMode = 'stardesk_guard' | 'dock_autohide' | 'always_visible';

type DesktopSettings = {
  taskbarMode: TaskbarMode | null;
  iconsEnabled: boolean;
  idleSeconds: number;
};

export default function WindowsDesktopControls() {
  const [settings, setSettings] = useState<DesktopSettings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const current = await invoke<DesktopSettings>('get_windows_desktop_settings');
        if (active && !saving.current) setSettings(current);
      } catch {
        if (active && !saving.current) setMessage('공유 데스크톱 설정을 읽지 못했습니다.');
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const save = async (patch: Partial<DesktopSettings>) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      setSettings(await invoke<DesktopSettings>('set_windows_desktop_settings', { patch }));
    } catch {
      setMessage('설정을 저장하지 못했습니다. 잠시 후 다시 시도하세요.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const delays = Array.from(new Set([5, 10, 15, 30, 60, 120, 180, settings?.idleSeconds ?? 15]))
    .sort((a, b) => a - b);

  return (
    <details className='border-base-300 w-full rounded-md border px-3 py-2 text-start text-sm'>
      <summary className='cursor-pointer font-medium'>Windows 작업 표시줄 및 바탕화면</summary>
      {settings && (
        <fieldset disabled={busy} className='mt-2 flex flex-col gap-2 text-xs'>
          <label className='flex flex-col gap-1'>
            작업 표시줄
            <select
              className='select select-bordered select-sm w-full'
              value={settings.taskbarMode ?? ''}
              onChange={(event) => void save({ taskbarMode: event.currentTarget.value as TaskbarMode })}
            >
              <option value='' disabled>Windows 설정 사용 중</option>
              <option value='stardesk_guard'>자동 숨김 · StarDesk 연결 중 표시</option>
              <option value='dock_autohide'>자동 숨김</option>
              <option value='always_visible'>항상 표시</option>
            </select>
          </label>
          <label className='flex items-center gap-2'>
            <input
              className='checkbox checkbox-sm'
              type='checkbox'
              checked={settings.iconsEnabled}
              onChange={(event) => void save({ iconsEnabled: event.currentTarget.checked })}
            />
            일정 시간 입력이 없을 때 바탕화면 아이콘 숨기기
          </label>
          {settings.iconsEnabled && (
            <label className='flex flex-col gap-1'>
              숨기기까지 대기
              <select
                className='select select-bordered select-sm w-full'
                value={settings.idleSeconds}
                onChange={(event) => void save({ idleSeconds: Number(event.currentTarget.value) })}
              >
                {delays.map((seconds) => (
                  <option key={seconds} value={seconds}>{seconds}초</option>
                ))}
              </select>
            </label>
          )}
          <p className='text-neutral-content'>
            FocusFense 및 StarDesk 작업 표시줄 도우미와 이 PC의 설정을 공유합니다.
          </p>
        </fieldset>
      )}
      {message && <p className='text-error mt-2 text-xs' role='status'>{message}</p>}
    </details>
  );
}

import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export default function UpdateDiagnosticsPreference() {
  const [enabled, setEnabled] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void invoke<boolean>('aieb_update_diagnostics_enabled')
      .then((value) => { if (active) setEnabled(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  const save = async (next: boolean) => {
    setSaving(true);
    setError(false);
    try {
      await invoke('aieb_set_update_diagnostics_enabled', { enabled: next });
      setEnabled(next);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className='max-w-72 text-xs'>
      <label className='flex items-center gap-2'>
        <input
          className='checkbox checkbox-sm'
          type='checkbox'
          checked={enabled === true}
          disabled={enabled === undefined || saving}
          onChange={(event) => void save(event.currentTarget.checked)}
        />
        업데이트 오류 진단 자동 보내기
      </label>
      <p className='text-neutral-content mt-1'>
        설치된 Codex를 통해 업데이트 단계, 버전, 오류 코드만 보냅니다.
      </p>
      {error && <p className='text-error mt-1' role='status'>진단 설정을 확인하지 못했습니다.</p>}
    </div>
  );
}

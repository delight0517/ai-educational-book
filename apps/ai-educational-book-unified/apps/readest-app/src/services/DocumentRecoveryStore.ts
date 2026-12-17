/**
 * DocumentRecoveryStore.ts
 *
 * 이중 안전 자동 저장 및 무손실 재해 복구 엔진 (Double-Buffering Crash Recovery).
 *
 * 1. 선행 즉시 + 쓰로틀(600ms) 동기 LocalStorage 미러링 (타이핑 중 동기 IPC 병목 제거)
 * 2. blur / Ctrl+S / pagehide 시 즉시 플러시(flushEmergencyMirror) 보장
 * 3. 10초 주기 타임스탬프 스냅샷 백업 (최근 15개 시점 유지)
 * 4. 앱 비정상 종료 / 재부팅 / 리로드 후 진입 시 자동 미저장 유실 감지 및 1-클릭 / 자동 복구
 * 5. 문서별 고유 키 분리 저장으로 다중 원고 데이터 교차 오염 방지
 */

export type DocumentBackupSnapshot = {
  documentId: string;
  title: string;
  body: string;
  timestamp: number;
  reason: 'keystroke' | 'interval' | 'pagehide' | 'beforeunload' | 'manual';
};

type MirrorEntry = {
  documentId: string;
  title: string;
  body: string;
  timestamp: number;
};

const EMERGENCY_MIRROR_PREFIX = 'aieb_emergency_mirror_v1_';
const SNAPSHOT_HISTORY_PREFIX = 'aieb_snapshot_history_v1_';
const MAX_SNAPSHOTS = 15;
const MIRROR_THROTTLE_MS = 600;

const lastWriteAtByDoc = new Map<string, number>();
const pendingMirrorsByDoc = new Map<string, MirrorEntry>();
const pendingTimersByDoc = new Map<string, ReturnType<typeof setTimeout>>();

const persistMirrorNow = (entry: MirrorEntry): void => {
  if (typeof window === 'undefined' || !entry.documentId) return;
  try {
    const payload = JSON.stringify(entry);
    window.localStorage.setItem(`${EMERGENCY_MIRROR_PREFIX}${entry.documentId}`, payload);
    lastWriteAtByDoc.set(entry.documentId, Date.now());
  } catch (err) {
    console.warn('[DocumentRecoveryStore] Failed to write emergency mirror:', err);
  }
};

/**
 * 대기 중인 비상 미러 버퍼를 즉시 LocalStorage에 플러시합니다.
 */
export const flushEmergencyMirror = (documentId?: string): void => {
  if (typeof window === 'undefined') return;
  const docIds = documentId ? [documentId] : Array.from(pendingMirrorsByDoc.keys());
  for (const id of docIds) {
    const timer = pendingTimersByDoc.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      pendingTimersByDoc.delete(id);
    }
    const pending = pendingMirrorsByDoc.get(id);
    if (pending) {
      pendingMirrorsByDoc.delete(id);
      persistMirrorNow(pending);
    }
  }
};

/**
 * 문서의 비상 동기 미러를 기록합니다.
 * 유휴 뒤 첫 키입력은 즉시 기록(0ms)하고, 연속 타이핑 중에는 600ms 주기로 코얼레싱하여
 * 타이핑 지연을 없애면서 크래시 복구 안전성을 유지합니다.
 */
export const writeEmergencyMirror = (documentId: string, title: string, body: string): void => {
  if (typeof window === 'undefined' || !documentId) return;
  const now = Date.now();
  const entry: MirrorEntry = {
    documentId,
    title,
    body,
    timestamp: now,
  };
  const lastWriteAt = lastWriteAtByDoc.get(documentId) ?? 0;
  const hasExistingKey = window.localStorage.getItem(`${EMERGENCY_MIRROR_PREFIX}${documentId}`) !== null;

  // Leading-edge immediate write on first input after idle (or if cleared externally)
  if (!hasExistingKey || now - lastWriteAt >= MIRROR_THROTTLE_MS) {
    const timer = pendingTimersByDoc.get(documentId);
    if (timer !== undefined) {
      clearTimeout(timer);
      pendingTimersByDoc.delete(documentId);
    }
    pendingMirrorsByDoc.delete(documentId);
    persistMirrorNow(entry);
    return;
  }

  // Coalesce rapid keystrokes in memory and flush on trailing edge
  pendingMirrorsByDoc.set(documentId, entry);
  if (!pendingTimersByDoc.has(documentId)) {
    const waitMs = Math.max(16, MIRROR_THROTTLE_MS - (now - lastWriteAt));
    const timer = setTimeout(() => {
      pendingTimersByDoc.delete(documentId);
      const latest = pendingMirrorsByDoc.get(documentId);
      if (latest) {
        pendingMirrorsByDoc.delete(documentId);
        persistMirrorNow(latest);
      }
    }, waitMs);
    pendingTimersByDoc.set(documentId, timer);
  }
};

/**
 * 문서의 비상 동기 미러를 조회합니다.
 */
export const readEmergencyMirror = (
  documentId: string,
): { title: string; body: string; timestamp: number } | null => {
  if (typeof window === 'undefined' || !documentId) return null;
  try {
    const raw = window.localStorage.getItem(`${EMERGENCY_MIRROR_PREFIX}${documentId}`);
    const pending = pendingMirrorsByDoc.get(documentId);
    if (!raw) {
      // Respect external localStorage.clear() when no active storage key exists
      return null;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.body === 'string') {
      const storedTs = typeof parsed.timestamp === 'number' ? parsed.timestamp : 0;
      if (pending && pending.timestamp >= storedTs) {
        return {
          title: pending.title,
          body: pending.body,
          timestamp: pending.timestamp,
        };
      }
      return {
        title: typeof parsed.title === 'string' ? parsed.title : '',
        body: parsed.body,
        timestamp: storedTs || Date.now(),
      };
    }
  } catch (err) {
    console.warn('[DocumentRecoveryStore] Failed to read emergency mirror:', err);
  }
  return null;
};

/**
 * 비상 미러 삭제 (정상적으로 IndexedDB에 영구 플러시 저장 완료 시 호출)
 */
export const clearEmergencyMirror = (documentId: string): void => {
  if (typeof window === 'undefined' || !documentId) return;
  try {
    const timer = pendingTimersByDoc.get(documentId);
    if (timer !== undefined) {
      clearTimeout(timer);
      pendingTimersByDoc.delete(documentId);
    }
    pendingMirrorsByDoc.delete(documentId);
    lastWriteAtByDoc.delete(documentId);
    window.localStorage.removeItem(`${EMERGENCY_MIRROR_PREFIX}${documentId}`);
  } catch {
    // ignore
  }
};

/**
 * 주기적 스냅샷 타임머신 백업 (최근 시점 15개 보관)
 */
export const pushSnapshotBackup = (snapshot: DocumentBackupSnapshot): void => {
  if (typeof window === 'undefined' || !snapshot.documentId) return;
  try {
    const key = `${SNAPSHOT_HISTORY_PREFIX}${snapshot.documentId}`;
    const raw = window.localStorage.getItem(key);
    let history: DocumentBackupSnapshot[] = [];
    if (raw) {
      try {
        history = JSON.parse(raw);
      } catch {
        history = [];
      }
    }

    // 직전 스냅샷과 내용이 완전히 동일하면 타임스탬프 갱신 생략
    const last = history[history.length - 1];
    if (last && last.title === snapshot.title && last.body === snapshot.body) {
      return;
    }

    history.push(snapshot);
    if (history.length > MAX_SNAPSHOTS) {
      history = history.slice(-MAX_SNAPSHOTS);
    }
    window.localStorage.setItem(key, JSON.stringify(history));
  } catch (err) {
    console.warn('[DocumentRecoveryStore] Failed to push snapshot backup:', err);
  }
};

/**
 * 문서의 스냅샷 히스토리 목록 조회
 */
export const getSnapshotHistory = (documentId: string): DocumentBackupSnapshot[] => {
  if (typeof window === 'undefined' || !documentId) return [];
  try {
    const key = `${SNAPSHOT_HISTORY_PREFIX}${documentId}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/**
 * 비정상 종료 후 복구 가능한 더 최신 데이터가 존재하는지 검사합니다.
 * @param documentId 문서 ID
 * @param dbBody 현재 IndexedDB에 저장되어 있던 본문
 * @returns 복구 가능한 데이터가 있으면 객체 반환, 없으면 null
 */
export const detectUnsavedContentLoss = (
  documentId: string,
  dbTitle: string,
  dbBody: string,
): { title: string; body: string; timestamp: number; charDiff: number } | null => {
  const mirror = readEmergencyMirror(documentId);
  if (!mirror) return null;

  // 본문이나 제목이 다르고, 미러의 본문 길이가 최소 1자 이상이거나 내용 변경이 있는 경우
  const isBodyDifferent = mirror.body !== dbBody;
  const isTitleDifferent = mirror.title !== dbTitle;

  if (isBodyDifferent || isTitleDifferent) {
    const charDiff = mirror.body.length - dbBody.length;
    // 복구 데이터가 의미 있는 경우 (더 길거나 내용이 다름)
    return {
      title: mirror.title,
      body: mirror.body,
      timestamp: mirror.timestamp,
      charDiff,
    };
  }

  return null;
};

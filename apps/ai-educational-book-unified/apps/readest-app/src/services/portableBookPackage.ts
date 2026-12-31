import type { BookDocument, BookWorkspace } from './bookDocuments';

export const PORTABLE_BOOK_FORMAT = 'aieb-portable-book' as const;
export const PORTABLE_BOOK_SCHEMA_VERSION = 1 as const;
export const PORTABLE_BOOK_FILE_EXTENSION = '.aieb-book.json' as const;
export const PORTABLE_BOOK_BACKUP_STORAGE_KEY = 'aieb_portable_package_backups_v1';
export const MAX_VERSION_HISTORY_ENTRIES = 20;
export const MAX_LOCAL_BACKUPS = 10;

export type ShareFormatKind = 'exported_epub' | 'exported_pdf' | 'exported_docx' | 'shared_editable_project';
export type CollaborationPermission = 'read' | 'write';
export type ConflictResolutionPolicy =
  | 'keep_both_with_backup'
  | 'prefer_latest_timestamp'
  | 'prefer_local'
  | 'prefer_remote';

export interface ShareFormatSpec {
  kind: ShareFormatKind;
  label: string;
  readOnly: boolean;
  supportsCollaborativeEdit: boolean;
  defaultConflictPolicy: ConflictResolutionPolicy;
  description: string;
}

export const SHARE_FORMAT_SPECS: Record<ShareFormatKind, ShareFormatSpec> = {
  exported_epub: {
    kind: 'exported_epub',
    label: 'EPUB 내보내기 (읽기 전용 배포)',
    readOnly: true,
    supportsCollaborativeEdit: false,
    defaultConflictPolicy: 'keep_both_with_backup',
    description: '독자용 전자책 배포 형식. 수신자는 읽기만 가능하며 원본 원고에 병합되지 않습니다.',
  },
  exported_pdf: {
    kind: 'exported_pdf',
    label: 'PDF 내보내기 (고정 레이아웃)',
    readOnly: true,
    supportsCollaborativeEdit: false,
    defaultConflictPolicy: 'keep_both_with_backup',
    description: '인쇄 및 고정 레이아웃 열람용 배포 형식. 공동편집 대상이 아닙니다.',
  },
  exported_docx: {
    kind: 'exported_docx',
    label: 'DOCX 내보내기 (문서 교환)',
    readOnly: true,
    supportsCollaborativeEdit: false,
    defaultConflictPolicy: 'keep_both_with_backup',
    description: '외부 워드프로세서 전달용 스냅샷. 재가져오기 시 로컬 원본을 백업 후 사본으로 생성합니다.',
  },
  shared_editable_project: {
    kind: 'shared_editable_project',
    label: '공유 편집 패키지 (.aieb-book.json)',
    readOnly: false,
    supportsCollaborativeEdit: true,
    defaultConflictPolicy: 'keep_both_with_backup',
    description: '본문, 메타데이터, 첨부 자산, 버전 이력을 포함하는 이식형 책 패키지입니다.',
  },
};

export interface PortableBookAsset {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  contentHash: string;
  dataUrl: string;
}

export interface PortableBookVersionEntry {
  versionId: string;
  savedAt: string;
  summary: string;
  contentHash: string;
  charCount: number;
  author?: string;
}

export interface PortableBookMetadata {
  documentId: string;
  title: string;
  author?: string;
  language: string;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
  charCount: number;
  contentHash: string;
}

export interface PortableBookShareSemantics {
  formatKind: ShareFormatKind;
  permission: CollaborationPermission;
  conflictPolicy: ConflictResolutionPolicy;
}

export interface PortableBookPackageV1 {
  format: typeof PORTABLE_BOOK_FORMAT;
  schemaVersion: typeof PORTABLE_BOOK_SCHEMA_VERSION;
  packageId: string;
  exportedAt: string;
  shareSemantics: PortableBookShareSemantics;
  metadata: PortableBookMetadata;
  content: {
    format: 'markdown';
    markdown: string;
  };
  assets: PortableBookAsset[];
  versionHistory: PortableBookVersionEntry[];
}

export interface LocalPackageBackupRecord {
  backupId: string;
  createdAt: string;
  reason: string;
  workspace: BookWorkspace;
}

export interface ImportPortableBookResult {
  workspace: BookWorkspace;
  importedDocument: BookDocument;
  conflictDetected: boolean;
  resolution: 'created_new' | 'identical_skipped' | 'kept_both_with_backup' | 'updated_remote' | 'kept_local';
  backupCreated: boolean;
  backupId: string | null;
}

/** Deterministic FNV-1a 32-bit hex digest for content integrity and version comparison. */
export function computeContentHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

const DATA_IMAGE_REGEX = /!\[([^\]]*)\]\((data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+))\)/g;

/** Extract deduplicated inline data-URI images from markdown into portable asset descriptors. */
export function extractPortableAssets(markdown: string): PortableBookAsset[] {
  const seenHashes = new Set<string>();
  const assets: PortableBookAsset[] = [];

  for (const match of markdown.matchAll(DATA_IMAGE_REGEX)) {
    const dataUrl = match[2];
    const mimeType = (match[3] || 'image/png').toLowerCase();
    const base64Payload = match[4] || '';
    if (!dataUrl || !base64Payload) continue;

    const contentHash = computeContentHash(dataUrl);
    if (seenHashes.has(contentHash)) continue;
    seenHashes.add(contentHash);

    const ext = MIME_TO_EXT[mimeType] || 'bin';
    const approxBytes = Math.floor((base64Payload.length * 3) / 4);
    assets.push({
      id: `asset-${contentHash}`,
      filename: `image-${assets.length + 1}-${contentHash}.${ext}`,
      mimeType,
      sizeBytes: approxBytes,
      contentHash,
      dataUrl,
    });
  }

  return assets;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/** Build a portable book package containing content, metadata, extracted assets, and version history. */
export function createPortableBookPackage(
  doc: BookDocument,
  options?: {
    author?: string;
    language?: string;
    permission?: CollaborationPermission;
    conflictPolicy?: ConflictResolutionPolicy;
    priorHistory?: PortableBookVersionEntry[];
    versionSummary?: string;
    nowIso?: string;
  },
): PortableBookPackageV1 {
  const nowIso = options?.nowIso || new Date().toISOString();
  const title = doc.title.trim() || '제목 없는 책';
  const body = doc.body || '';
  const contentHash = computeContentHash(`${title}\n\n${body}`);
  const assets = extractPortableAssets(body);

  const priorHistory = Array.isArray(options?.priorHistory) ? options.priorHistory : [];
  const lastEntry = priorHistory[priorHistory.length - 1];
  const nextEntry: PortableBookVersionEntry = {
    versionId: `ver-${contentHash}-${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}`,
    savedAt: doc.updatedAt || nowIso,
    summary: options?.versionSummary || (priorHistory.length === 0 ? '초기 패키지 스냅샷' : '원고 업데이트'),
    contentHash,
    charCount: body.length,
    ...(options?.author ? { author: options.author } : {}),
  };

  const mergedHistory =
    lastEntry && lastEntry.contentHash === contentHash
      ? priorHistory.slice(-MAX_VERSION_HISTORY_ENTRIES)
      : [...priorHistory, nextEntry].slice(-MAX_VERSION_HISTORY_ENTRIES);

  return {
    format: PORTABLE_BOOK_FORMAT,
    schemaVersion: PORTABLE_BOOK_SCHEMA_VERSION,
    packageId: `pkg-${doc.id}-${contentHash}`,
    exportedAt: nowIso,
    shareSemantics: {
      formatKind: 'shared_editable_project',
      permission: options?.permission ?? 'read',
      conflictPolicy: options?.conflictPolicy ?? 'keep_both_with_backup',
    },
    metadata: {
      documentId: doc.id,
      title,
      ...(options?.author ? { author: options.author } : {}),
      language: options?.language || 'ko',
      createdAt: doc.createdAt || nowIso,
      updatedAt: doc.updatedAt || nowIso,
      wordCount: countWords(body),
      charCount: body.length,
      contentHash,
    },
    content: {
      format: 'markdown',
      markdown: body,
    },
    assets,
    versionHistory: mergedHistory,
  };
}

export function serializePortableBookPackage(pkg: PortableBookPackageV1): string {
  return JSON.stringify(pkg, null, 2);
}

/** Validate and parse a serialized PortableBookPackageV1 JSON payload. */
export function parsePortableBookPackage(rawJson: string): PortableBookPackageV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('휴대용 책 패키지 JSON 형식이 올바르지 않습니다.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('휴대용 책 패키지 루트 객체가 올바르지 않습니다.');
  }

  const candidate = parsed as Partial<PortableBookPackageV1>;
  if (candidate.format !== PORTABLE_BOOK_FORMAT) {
    throw new Error('지원하지 않는 책 패키지 형식입니다. (.aieb-book.json 전용)');
  }
  if (candidate.schemaVersion !== PORTABLE_BOOK_SCHEMA_VERSION) {
    throw new Error(`지원하지 않는 패키지 스키마 버전입니다: ${String(candidate.schemaVersion)}`);
  }
  if (!candidate.metadata || typeof candidate.metadata.documentId !== 'string' || typeof candidate.metadata.title !== 'string') {
    throw new Error('패키지 메타데이터(documentId/title)가 누락되었습니다.');
  }
  if (!candidate.content || candidate.content.format !== 'markdown' || typeof candidate.content.markdown !== 'string') {
    throw new Error('패키지 본문(content.markdown)이 누락되었습니다.');
  }
  if (!Array.isArray(candidate.assets) || !Array.isArray(candidate.versionHistory)) {
    throw new Error('패키지 자산(assets) 또는 버전 이력(versionHistory) 형식이 올바르지 않습니다.');
  }

  const expectedHash = computeContentHash(`${candidate.metadata.title}\n\n${candidate.content.markdown}`);
  if (candidate.metadata.contentHash !== expectedHash) {
    throw new Error('책 패키지 본문 무결성 검증에 실패했습니다. 원본 파일을 다시 확인하세요.');
  }

  return candidate as PortableBookPackageV1;
}

function readBackupRecords(): LocalPackageBackupRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(PORTABLE_BOOK_BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalPackageBackupRecord[]) : [];
  } catch {
    return [];
  }
}

function writeBackupRecords(records: LocalPackageBackupRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      PORTABLE_BOOK_BACKUP_STORAGE_KEY,
      JSON.stringify(records.slice(-MAX_LOCAL_BACKUPS)),
    );
  } catch {
    // Ignore storage quota errors so non-destructive import can still return in-memory workspace
  }
}

/** Persist a bounded snapshot of the current workspace before importing or merging external packages. */
export function createLocalPackageBackup(
  workspace: BookWorkspace,
  reason = '휴대용 책 패키지 가져오기 전 자동 백업',
  nowIso = new Date().toISOString(),
): LocalPackageBackupRecord {
  const clonedWorkspace: BookWorkspace = {
    activeId: workspace.activeId,
    documents: workspace.documents.map((doc) => ({ ...doc })),
  };
  const record: LocalPackageBackupRecord = {
    backupId: `backup-${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: nowIso,
    reason,
    workspace: clonedWorkspace,
  };
  const existing = readBackupRecords();
  writeBackupRecords([...existing, record]);
  return record;
}

export function listLocalPackageBackups(): LocalPackageBackupRecord[] {
  return readBackupRecords().slice().reverse();
}

export function restoreLocalPackageBackup(backupId: string): BookWorkspace | null {
  const found = readBackupRecords().find((entry) => entry.backupId === backupId);
  if (!found) return null;
  return {
    activeId: found.workspace.activeId,
    documents: found.workspace.documents.map((doc) => ({ ...doc })),
  };
}

/**
 * Import a portable book package into the local workspace while always preserving
 * a local backup and applying explicit conflict resolution semantics.
 */
export function importPortableBookPackage(
  workspace: BookWorkspace,
  pkg: PortableBookPackageV1,
  options?: {
    conflictPolicy?: ConflictResolutionPolicy;
    nowIso?: string;
  },
): ImportPortableBookResult {
  const nowIso = options?.nowIso || new Date().toISOString();
  const conflictPolicy = options?.conflictPolicy ?? pkg.shareSemantics?.conflictPolicy ?? 'keep_both_with_backup';
  const backup = createLocalPackageBackup(workspace, `패키지 가져오기(${pkg.metadata.title}) 전 원본 보호`, nowIso);

  const existingDoc = workspace.documents.find((doc) => doc.id === pkg.metadata.documentId);
  if (!existingDoc) {
    const createdDoc: BookDocument = {
      id: pkg.metadata.documentId,
      title: pkg.metadata.title,
      body: pkg.content.markdown,
      createdAt: pkg.metadata.createdAt || nowIso,
      updatedAt: pkg.metadata.updatedAt || nowIso,
      filePath: null,
      fileDirty: true,
      legacyMirrorRevision: `pkg-${pkg.metadata.contentHash}`,
    };
    return {
      workspace: {
        activeId: createdDoc.id,
        documents: [createdDoc, ...workspace.documents],
      },
      importedDocument: createdDoc,
      conflictDetected: false,
      resolution: 'created_new',
      backupCreated: true,
      backupId: backup.backupId,
    };
  }

  const localHash = computeContentHash(`${existingDoc.title.trim() || '제목 없는 책'}\n\n${existingDoc.body || ''}`);
  if (localHash === pkg.metadata.contentHash) {
    return {
      workspace,
      importedDocument: existingDoc,
      conflictDetected: false,
      resolution: 'identical_skipped',
      backupCreated: true,
      backupId: backup.backupId,
    };
  }

  if (conflictPolicy === 'prefer_local') {
    return {
      workspace,
      importedDocument: existingDoc,
      conflictDetected: true,
      resolution: 'kept_local',
      backupCreated: true,
      backupId: backup.backupId,
    };
  }

  if (conflictPolicy === 'prefer_latest_timestamp') {
    const localTime = new Date(existingDoc.updatedAt || existingDoc.createdAt || 0).getTime();
    const remoteTime = new Date(pkg.metadata.updatedAt || pkg.exportedAt || 0).getTime();
    if (localTime >= remoteTime) {
      return {
        workspace,
        importedDocument: existingDoc,
        conflictDetected: true,
        resolution: 'kept_local',
        backupCreated: true,
        backupId: backup.backupId,
      };
    }
  }

  if (conflictPolicy === 'prefer_remote' || conflictPolicy === 'prefer_latest_timestamp') {
    const updatedDoc: BookDocument = {
      ...existingDoc,
      title: pkg.metadata.title,
      body: pkg.content.markdown,
      updatedAt: pkg.metadata.updatedAt || nowIso,
      fileDirty: true,
      legacyMirrorRevision: `pkg-${pkg.metadata.contentHash}`,
    };
    return {
      workspace: {
        activeId: updatedDoc.id,
        documents: workspace.documents.map((doc) => (doc.id === updatedDoc.id ? updatedDoc : doc)),
      },
      importedDocument: updatedDoc,
      conflictDetected: true,
      resolution: 'updated_remote',
      backupCreated: true,
      backupId: backup.backupId,
    };
  }

  // Default safe policy: keep_both_with_backup
  const conflictCopyId = `${pkg.metadata.documentId}-import-${pkg.metadata.contentHash}`;
  const conflictCopy: BookDocument = {
    id: conflictCopyId,
    title: `${pkg.metadata.title} (가져온 사본)`,
    body: pkg.content.markdown,
    createdAt: pkg.metadata.createdAt || nowIso,
    updatedAt: nowIso,
    filePath: null,
    fileDirty: true,
    legacyMirrorRevision: `pkg-${pkg.metadata.contentHash}`,
  };

  return {
    workspace: {
      activeId: conflictCopy.id,
      documents: [conflictCopy, ...workspace.documents],
    },
    importedDocument: conflictCopy,
    conflictDetected: true,
    resolution: 'kept_both_with_backup',
    backupCreated: true,
    backupId: backup.backupId,
  };
}

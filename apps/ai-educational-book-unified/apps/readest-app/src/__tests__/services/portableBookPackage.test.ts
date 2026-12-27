import { beforeEach, describe, expect, it } from 'vitest';
import type { BookDocument, BookWorkspace } from '@/services/bookDocuments';
import {
  PORTABLE_BOOK_BACKUP_STORAGE_KEY,
  PORTABLE_BOOK_FORMAT,
  PORTABLE_BOOK_SCHEMA_VERSION,
  SHARE_FORMAT_SPECS,
  createPortableBookPackage,
  importPortableBookPackage,
  listLocalPackageBackups,
  parsePortableBookPackage,
  restoreLocalPackageBackup,
  serializePortableBookPackage,
} from '@/services/portableBookPackage';

const makeDoc = (overrides?: Partial<BookDocument>): BookDocument => ({
  id: 'book-1',
  title: '테스트 교육 도서',
  body: '첫 번째 문단입니다.\n\n![그림](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB)',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
  filePath: null,
  fileDirty: false,
  legacyMirrorRevision: 'rev-1',
  ...overrides,
});

const makeWorkspace = (docs: BookDocument[]): BookWorkspace => ({
  activeId: docs[0]?.id || '',
  documents: docs,
});

describe('portableBookPackage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defines clear share format semantics separating read-only exports from editable projects', () => {
    expect(SHARE_FORMAT_SPECS.exported_epub.readOnly).toBe(true);
    expect(SHARE_FORMAT_SPECS.exported_pdf.readOnly).toBe(true);
    expect(SHARE_FORMAT_SPECS.exported_docx.readOnly).toBe(true);
    expect(SHARE_FORMAT_SPECS.shared_editable_project.readOnly).toBe(false);
    expect(SHARE_FORMAT_SPECS.shared_editable_project.supportsCollaborativeEdit).toBe(true);
    expect(SHARE_FORMAT_SPECS.shared_editable_project.defaultConflictPolicy).toBe('keep_both_with_backup');
  });

  it('creates and parses a portable book package with metadata, deduplicated assets, and version history', () => {
    const doc = makeDoc({
      body: [
        '본문 시작',
        '![img1](data:image/png;base64,AAAA)',
        '![img1-dup](data:image/png;base64,AAAA)',
        '![img2](data:image/jpeg;base64,BBBB)',
      ].join('\n\n'),
    });

    const pkg1 = createPortableBookPackage(doc, {
      author: '홍길동',
      permission: 'write',
      nowIso: '2026-12-13T05:00:00.000Z',
    });

    expect(pkg1.format).toBe(PORTABLE_BOOK_FORMAT);
    expect(pkg1.schemaVersion).toBe(PORTABLE_BOOK_SCHEMA_VERSION);
    expect(pkg1.metadata.documentId).toBe('book-1');
    expect(pkg1.metadata.author).toBe('홍길동');
    expect(pkg1.assets).toHaveLength(2);
    expect(pkg1.assets[0]?.mimeType).toBe('image/png');
    expect(pkg1.assets[1]?.mimeType).toBe('image/jpeg');
    expect(pkg1.versionHistory).toHaveLength(1);

    const updatedDoc = makeDoc({
      body: '수정된 본문입니다.',
      updatedAt: '2026-12-13T06:00:00.000Z',
    });
    const pkg2 = createPortableBookPackage(updatedDoc, {
      priorHistory: pkg1.versionHistory,
      versionSummary: '2차 교정',
      nowIso: '2026-12-13T06:00:00.000Z',
    });

    expect(pkg2.versionHistory).toHaveLength(2);
    expect(pkg2.versionHistory[1]?.summary).toBe('2차 교정');

    const serialized = serializePortableBookPackage(pkg2);
    const parsed = parsePortableBookPackage(serialized);
    expect(parsed.metadata.contentHash).toBe(pkg2.metadata.contentHash);
    expect(parsed.content.markdown).toBe('수정된 본문입니다.');
  });

  it('rejects packages whose title or body no longer matches their content hash', () => {
    const pkg = createPortableBookPackage(makeDoc());
    expect(() => parsePortableBookPackage(serializePortableBookPackage(pkg))).not.toThrow();
    const alteredBody = { ...pkg, content: { ...pkg.content, markdown: '변경한 본문' } };
    const alteredTitle = { ...pkg, metadata: { ...pkg.metadata, title: '변경한 제목' } };
    expect(() => parsePortableBookPackage(serializePortableBookPackage(alteredBody))).toThrow('무결성');
    expect(() => parsePortableBookPackage(serializePortableBookPackage(alteredTitle))).toThrow('무결성');
  });

  it('rejects invalid or unsupported package payloads', () => {
    expect(() => parsePortableBookPackage('{not-json')).toThrow('JSON 형식');
    expect(() => parsePortableBookPackage(JSON.stringify({ format: 'other', schemaVersion: 1 }))).toThrow(
      '지원하지 않는 책 패키지 형식',
    );
    expect(() =>
      parsePortableBookPackage(JSON.stringify({ format: PORTABLE_BOOK_FORMAT, schemaVersion: 99 })),
    ).toThrow('스키마 버전');
  });

  it('preserves local original & creates backup on conflict with keep_both_with_backup', () => {
    const localDoc = makeDoc({ body: '로컬 원본 내용' });
    const workspace = makeWorkspace([localDoc]);
    const incomingPkg = createPortableBookPackage(
      makeDoc({ body: '다른 기기에서 수정된 내용', updatedAt: '2026-12-13T07:00:00.000Z' }),
      { conflictPolicy: 'keep_both_with_backup' },
    );

    const result = importPortableBookPackage(workspace, incomingPkg, {
      nowIso: '2026-12-13T08:00:00.000Z',
    });

    expect(result.conflictDetected).toBe(true);
    expect(result.resolution).toBe('kept_both_with_backup');
    expect(result.backupCreated).toBe(true);
    expect(result.backupId).toBeTruthy();
    expect(result.workspace.documents).toHaveLength(2);

    const originalAfter = result.workspace.documents.find((d) => d.id === 'book-1');
    expect(originalAfter?.body).toBe('로컬 원본 내용');
    expect(result.importedDocument.title).toContain('(가져온 사본)');

    const backups = listLocalPackageBackups();
    expect(backups).toHaveLength(1);
    expect(window.localStorage.getItem(PORTABLE_BOOK_BACKUP_STORAGE_KEY)).toBeTruthy();

    const restored = restoreLocalPackageBackup(result.backupId!);
    expect(restored?.documents).toHaveLength(1);
    expect(restored?.documents[0]?.body).toBe('로컬 원본 내용');
  });

  it('respects prefer_latest_timestamp and prefer_local conflict policies', () => {
    const localNewer = makeDoc({
      body: '최신 로컬 내용',
      updatedAt: '2026-12-13T09:00:00.000Z',
    });
    const olderPkg = createPortableBookPackage(
      makeDoc({ body: '구버전 원격 내용', updatedAt: '2026-12-12T09:00:00.000Z' }),
    );

    const keepLocalRes = importPortableBookPackage(makeWorkspace([localNewer]), olderPkg, {
      conflictPolicy: 'prefer_latest_timestamp',
    });
    expect(keepLocalRes.resolution).toBe('kept_local');
    expect(keepLocalRes.workspace.documents[0]?.body).toBe('최신 로컬 내용');

    const newerPkg = createPortableBookPackage(
      makeDoc({ body: '더 최신 원격 내용', updatedAt: '2026-12-13T10:00:00.000Z' }),
    );
    const updateRemoteRes = importPortableBookPackage(makeWorkspace([localNewer]), newerPkg, {
      conflictPolicy: 'prefer_latest_timestamp',
    });
    expect(updateRemoteRes.resolution).toBe('updated_remote');
    expect(updateRemoteRes.workspace.documents[0]?.body).toBe('더 최신 원격 내용');
  });
});

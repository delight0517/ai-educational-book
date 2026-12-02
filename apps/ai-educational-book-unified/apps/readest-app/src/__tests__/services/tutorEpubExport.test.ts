import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { DocumentLoader } from '@/libs/document';
import { buildTutorEpub } from '@/services/tutorEpubExport';

describe('buildTutorEpub', () => {
  it('creates a valid chaptered EPUB archive with a stored mimetype first entry', () => {
    const epub = buildTutorEpub(
      'Feynman 노트북',
      [
        '# Feynman — 물리학 노트북',
        '',
        '> 참고 강의: [강의](https://example.com/lesson)',
        '',
        '## 1장 · 경사 하강법',
        '',
        '### 학생 질문',
        '',
        '왜 손실이 줄어드나요?',
        '',
        '### 파인만 선생님 답변',
        '',
        '가중치를 갱신하기 때문입니다.',
        '',
        '## 2장 · 기울기',
        '',
        '기울기는 손실이 변하는 방향입니다.',
        '<script>alert("x")</script>',
      ].join('\n'),
    );

    expect(new DataView(epub.buffer, epub.byteOffset).getUint32(0, true)).toBe(0x04034b50);
    expect(new DataView(epub.buffer, epub.byteOffset).getUint16(8, true)).toBe(0);
    const firstNameLength = new DataView(epub.buffer, epub.byteOffset).getUint16(26, true);
    expect(new TextDecoder().decode(epub.slice(30, 30 + firstNameLength))).toBe('mimetype');

    const files = unzipSync(epub);
    for (const path of ['META-INF/container.xml', 'OEBPS/package.opf', 'OEBPS/nav.xhtml']) {
      const xml = new DOMParser().parseFromString(strFromU8(files[path]!), 'application/xml');
      expect(xml.querySelector('parsererror')).toBeNull();
    }
    expect(strFromU8(files['mimetype']!)).toBe('application/epub+zip');
    expect(strFromU8(files['OEBPS/nav.xhtml']!)).toContain('2장 · 기울기');
    expect(strFromU8(files['OEBPS/package.opf']!)).toContain('chapter-2.xhtml');

    const firstChapter = strFromU8(files['OEBPS/text/chapter-2.xhtml']!);
    const xmlDoc = new DOMParser().parseFromString(firstChapter, 'application/xhtml+xml');
    expect(xmlDoc.querySelector('parsererror')).toBeNull();
    expect(firstChapter).toContain('왜 손실이 줄어드나요?');
    expect(firstChapter).toContain('가중치를 갱신하기 때문입니다.');
    expect(firstChapter).not.toContain('<script');
  });

  it('opens the exported archive through the app EPUB document loader', async () => {
    const bytes = buildTutorEpub(
      'Tutor notes',
      '# Tutor notes\n\n## 1장 · 질문\n\n### 학생 질문\n\n왜 기억해야 하나요?\n\n### 선생님 답변\n\n복습하면 오래 기억합니다.',
    );
    const content = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const file = new File([content], 'tutor-notes.epub', { type: 'application/epub+zip' });
    const { book, format } = await new DocumentLoader(file).open();
    try {
      expect(format).toBe('EPUB');
      expect(book.sections.length).toBeGreaterThan(1);
      const chapter = await book.sections.at(-1)!.createDocument();
      expect(chapter.body.textContent).toContain('왜 기억해야 하나요?');
      expect(chapter.body.textContent).toContain('복습하면 오래 기억합니다.');
    } finally {
      await book.destroy?.();
    }
  });
});

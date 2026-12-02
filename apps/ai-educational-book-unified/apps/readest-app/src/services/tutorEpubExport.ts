import DOMPurify from 'dompurify';
import { zipSync, strToU8 } from 'fflate';
import { marked } from 'marked';

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

interface EpubChapter {
  title: string;
  markdown: string;
}

const escapeXml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const splitConversationChapters = (markdown: string): EpubChapter[] => {
  const headings = [...markdown.matchAll(/^## (\d+장 · .+)$/gm)];
  if (!headings.length) {
    return [{ title: '대화 기록', markdown }];
  }

  const chapters: EpubChapter[] = [];
  const introduction = markdown.slice(0, headings[0]!.index).trim();
  if (introduction) chapters.push({ title: '강의 노트', markdown: introduction });

  headings.forEach((heading, index) => {
    const start = heading.index!;
    const end = headings[index + 1]?.index ?? markdown.length;
    chapters.push({
      title: heading[1]!,
      markdown: markdown.slice(start, end).trim(),
    });
  });
  return chapters;
};

const renderXhtml = (title: string, markdown: string) => {
  const html = DOMPurify.sanitize(marked.parse(markdown, { async: false }));
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const document = window.document.implementation.createDocument(XHTML_NS, 'html', null);
  const root = document.documentElement;
  root.setAttributeNS(XML_NS, 'xml:lang', 'ko');

  const head = document.createElementNS(XHTML_NS, 'head');
  const meta = document.createElementNS(XHTML_NS, 'meta');
  meta.setAttribute('charset', 'utf-8');
  head.append(meta);
  const titleNode = document.createElementNS(XHTML_NS, 'title');
  titleNode.textContent = title;
  head.append(titleNode);

  const body = document.createElementNS(XHTML_NS, 'body');
  for (const child of [...parsed.body.childNodes]) {
    body.append(document.importNode(child, true));
  }
  root.append(head, body);
  return new XMLSerializer().serializeToString(document);
};

/**
 * Build a portable EPUB 3 archive from the tutor's chapter-formatted Markdown.
 * The first uncompressed ZIP entry is the required EPUB mimetype marker.
 */
export const buildTutorEpub = (title: string, markdown: string): Uint8Array => {
  const chapters = splitConversationChapters(markdown);
  const identifier = `urn:aieb:tutor:${Date.now()}:${title.length}`;
  const chapterFiles = chapters.map((chapter, index) => ({
    id: `chapter-${index + 1}`,
    href: `text/chapter-${index + 1}.xhtml`,
    title: chapter.title,
    content: renderXhtml(chapter.title, chapter.markdown),
  }));

  const navItems = chapterFiles
    .map((chapter) => `<li><a href="${chapter.href}">${escapeXml(chapter.title)}</a></li>`)
    .join('');
  const manifest = chapterFiles
    .map(
      (chapter) =>
        `<item id="${chapter.id}" href="${chapter.href}" media-type="application/xhtml+xml"/>`,
    )
    .join('');
  const spine = chapterFiles.map((chapter) => `<itemref idref="${chapter.id}"/>`).join('');

  const files: Record<string, Uint8Array> = {
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
        '<rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>' +
        '</rootfiles></container>',
    ),
    'OEBPS/package.opf': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">' +
        `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">${escapeXml(identifier)}</dc:identifier><dc:title>${escapeXml(title)}</dc:title><dc:language>ko</dc:language></metadata>` +
        `<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest}</manifest>` +
        `<spine>${spine}</spine></package>`,
    ),
    'OEBPS/nav.xhtml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>' +
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ko">' +
        `<head><title>${escapeXml(title)} 목차</title></head><body><nav epub:type="toc" id="toc"><h1>목차</h1><ol>${navItems}</ol></nav></body></html>`,
    ),
    ...Object.fromEntries(
      chapterFiles.map((chapter) => [`OEBPS/${chapter.href}`, strToU8(chapter.content)]),
    ),
  };

  return zipSync(files, { level: 0 });
};

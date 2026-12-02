import { describe, expect, it, beforeAll } from 'vitest';
import { join } from 'path';
import { refreshPdfVocabularyHighlights } from '@/app/reader/utils/vocabularyHighlights';
import { DocumentLoader } from '@/libs/document';

const createOnePagePdf = () => {
  const stream = 'BT\n/F1 12 Tf\n20 80 Td\n(Learning makes learning easier.) Tj\nET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new File([new TextEncoder().encode(pdf)], 'vocabulary-fixture.pdf', {
    type: 'application/pdf',
  });
};

describe('PDF vocabulary import text and highlight path', () => {
  beforeAll(async () => {
    await import('@pdfjs/pdf.min.mjs');
    const pdfjsLib = (globalThis as Record<string, unknown>)['pdfjsLib'] as {
      GlobalWorkerOptions: { workerSrc: string };
    };
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      `file://${join(process.cwd(), '../../node_modules/.pnpm/pdfjs-dist@6.2.108/node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs')}`,
    ).href;
  });

  it('parses PDF.js text and marks saved Learning vocabulary on its text layer', async () => {
    const { book, format } = await new DocumentLoader(createOnePagePdf()).open();
    try {
      expect(format).toBe('PDF');
      expect(book.sections).toHaveLength(1);

      const page = await book.sections[0]!.createDocument();
      const textLayer = page.querySelector('.textLayer');
      expect(textLayer?.textContent).toContain('Learning makes learning easier.');

      refreshPdfVocabularyHighlights(page, new Map([['learning', '배움']]));
      expect(textLayer?.querySelectorAll('mark.aieb-pdf-vocabulary-highlight')).toHaveLength(2);
      expect(textLayer?.textContent).toContain('Learning makes learning easier.');
    } finally {
      await book.destroy?.();
    }
  });
});

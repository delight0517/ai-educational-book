import { beforeEach, describe, expect, it } from 'vitest';
import { refreshPdfVocabularyHighlights } from '@/app/reader/utils/vocabularyHighlights';

describe('refreshPdfVocabularyHighlights', () => {
  let doc: Document;

  beforeEach(() => {
    doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML =
      '<div class="textLayer"><span>Learning makes learning easier.</span></div>' +
      '<p>Learning outside the PDF text layer stays untouched.</p>';
  });

  it('highlights Learning words only in PDF text layers and safely refreshes/removes them', () => {
    const words = new Map<string, string | undefined>([['learning', '배움']]);

    refreshPdfVocabularyHighlights(doc, words);
    expect(doc.querySelectorAll('mark.aieb-pdf-vocabulary-highlight')).toHaveLength(2);
    expect(doc.querySelector('.textLayer')?.textContent).toBe('Learning makes learning easier.');
    expect(doc.querySelector('p')?.textContent).toBe(
      'Learning outside the PDF text layer stays untouched.',
    );

    refreshPdfVocabularyHighlights(doc, words);
    expect(doc.querySelectorAll('mark.aieb-pdf-vocabulary-highlight')).toHaveLength(2);
    expect(doc.querySelector('.textLayer')?.textContent).toBe('Learning makes learning easier.');

    refreshPdfVocabularyHighlights(doc, new Map());
    expect(doc.querySelectorAll('mark.aieb-pdf-vocabulary-highlight')).toHaveLength(0);
    expect(doc.querySelector('.textLayer')?.textContent).toBe('Learning makes learning easier.');
  });
});

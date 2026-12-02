const HIGHLIGHT_CLASS = 'aieb-pdf-vocabulary-highlight';
const TOKEN_PATTERN = /[\p{L}\p{M}][\p{L}\p{M}\p{N}'’\-]*/gu;

const normalizeWord = (word: string) => word.normalize('NFKC').toLocaleLowerCase();

const clearHighlights = (doc: Document) => {
  const roots = [...doc.querySelectorAll('.textLayer')];
  for (const mark of doc.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  }
  roots.forEach((root) => root.normalize());
};

/**
 * Mark saved Learning words in PDF.js text layers without injecting ruby glosses
 * into fixed-layout pages. Wrappers preserve the page text and selection range.
 */
export const refreshPdfVocabularyHighlights = (
  doc: Document,
  learningWords: ReadonlyMap<string, string | undefined>,
): void => {
  clearHighlights(doc);
  if (learningWords.size === 0) return;

  const terms = new Set([...learningWords.keys()].map(normalizeWord));
  const nodeFilter = doc.defaultView?.NodeFilter;
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, nodeFilter?.SHOW_TEXT ?? 4, {
    acceptNode: (node) => {
      const parent = (node as Text).parentElement;
      if (!parent?.closest('.textLayer')) return nodeFilter?.FILTER_REJECT ?? 2;
      if (parent.closest(`mark.${HIGHLIGHT_CLASS}, script, style`)) {
        return nodeFilter?.FILTER_REJECT ?? 2;
      }
      return nodeFilter?.FILTER_ACCEPT ?? 1;
    },
  });
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    textNodes.push(node as Text);
  }

  for (const node of textNodes) {
    const matches = [...node.data.matchAll(TOKEN_PATTERN)].filter((match) =>
      terms.has(normalizeWord(match[0])),
    );
    for (const match of matches.reverse()) {
      const word = match[0];
      const start = match.index;
      const range = doc.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + word.length);
      const mark = doc.createElement('mark');
      mark.className = HIGHLIGHT_CLASS;
      mark.dataset['vocabularyWord'] = word;
      mark.title = '학습 단어';
      mark.style.backgroundColor = 'rgba(250, 204, 21, 0.36)';
      mark.style.borderRadius = '0.12em';
      mark.style.color = 'inherit';
      try {
        mark.appendChild(range.extractContents());
        range.insertNode(mark);
      } catch {
        // A PDF page can be replaced while its text layer is being refreshed.
      }
    }
  }
};

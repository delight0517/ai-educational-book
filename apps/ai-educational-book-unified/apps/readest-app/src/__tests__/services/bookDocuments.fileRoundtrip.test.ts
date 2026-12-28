import { describe, it, expect } from 'vitest';
import {
  createBookDocument,
  importBookMarkdownDocument,
  selectBookDocument,
  serializeBookDocument,
  updateBookDocument,
  type BookWorkspace,
} from '../../services/bookDocuments';

describe('Book Document synthetic round-trip operations', () => {
  const createEmptyWorkspace = (): BookWorkspace => ({
    activeId: '',
    documents: [],
  });

  it('creates and tracks a synthetic disposable book document', () => {
    const initial = createEmptyWorkspace();
    const workspace = createBookDocument(initial, 'Synthetic Test Book');

    expect(workspace.documents.length).toBe(1);
    expect(workspace.activeId).toBe(workspace.documents[0]!.id);
    expect(workspace.documents[0]!.title).toBe('Synthetic Test Book');
    expect(workspace.documents[0]!.body).toBe('');
    expect(workspace.documents[0]!.filePath).toBeNull();
    expect(workspace.documents[0]!.fileDirty).toBe(false);
  });

  it('updates title, body, and native file dirty state', () => {
    const initial = createEmptyWorkspace();
    const withDoc = createBookDocument(initial, 'Draft');
    const docId = withDoc.activeId;

    const updated = updateBookDocument(withDoc, docId, {
      title: 'Updated Synthetic Title',
      body: '# Chapter 1\n\nSynthetic test content.',
      filePath: '/synthetic/test/path/my-book.md',
      fileDirty: true,
    });

    const active = updated.documents.find((d) => d.id === docId);
    expect(active).toBeDefined();
    expect(active?.title).toBe('Updated Synthetic Title');
    expect(active?.body).toContain('Synthetic test content.');
    expect(active?.filePath).toBe('/synthetic/test/path/my-book.md');
    expect(active?.fileDirty).toBe(true);
  });

  it('switches active document selection correctly', () => {
    const initial = createEmptyWorkspace();
    const step1 = createBookDocument(initial, 'First Book');
    const firstId = step1.activeId;
    const step2 = createBookDocument(step1, 'Second Book');
    const secondId = step2.activeId;

    expect(step2.activeId).toBe(secondId);
    const selectedFirst = selectBookDocument(step2, firstId);
    expect(selectedFirst.activeId).toBe(firstId);
  });
 
  it('reopens the exact serialized Markdown into title, body, and file association', () => {
    const path = 'C:\\books\\my-book.md';
    const initial = createEmptyWorkspace();
    const source = createBookDocument(initial, 'My Book');
    const edited = updateBookDocument(source, source.activeId, {
      body: 'Chapter 1\n\nSaved content.',
      filePath: path,
      fileDirty: true,
    });
    const fileText = serializeBookDocument(edited.documents[0]!);
    const reopened = importBookMarkdownDocument(createEmptyWorkspace(), path, path, fileText);
    const active = reopened.documents.find((document) => document.id === reopened.activeId);

    expect(active?.title).toBe('My Book');
    expect(active?.body).toBe('Chapter 1\n\nSaved content.');
    expect(active?.filePath).toBe(path);
    expect(active?.fileDirty).toBe(false);
  });

  it('updates the existing document when the same Markdown path is reopened', () => {
    const path = 'C:\\books\\my-book.md';
    const original = createBookDocument(createEmptyWorkspace(), 'Old title');
    const docId = original.activeId;
    const withPath = updateBookDocument(original, docId, { filePath: path, fileDirty: true });
    const reopened = importBookMarkdownDocument(withPath, path, path, '# New title\n\nUpdated content.');

    expect(reopened.documents).toHaveLength(1);
    expect(reopened.activeId).toBe(docId);
    expect(reopened.documents[0]!.title).toBe('New title');
    expect(reopened.documents[0]!.body).toBe('Updated content.');
    expect(reopened.documents[0]!.fileDirty).toBe(false);
  });
});

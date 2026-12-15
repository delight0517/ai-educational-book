import type { BookDocument, BookWorkspace } from '@/services/bookDocuments';

// Notes tagged #claude are copied here as markdown so Claude can read them in Google Drive.
export const CLAUDE_INBOX_DIR = '/AI-Educational-Book/AIEB to Claude';

const TAG_PATTERN = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu;

export const extractTags = (text: string): string[] => {
  const tags: string[] = [];
  for (const match of text.matchAll(TAG_PATTERN)) {
    const tag = match[1]!.toLowerCase();
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
};

const documentTags = (document: BookDocument) => extractTags(`${document.title}\n${document.body}`);

export const hasClaudeTag = (document: BookDocument) => documentTags(document).includes('claude');

export const buildClaudeInboxMarkdown = (document: BookDocument): string => {
  const title = document.title.trim() || '새 책';
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    `created: ${document.createdAt}`,
    `updated: ${document.updatedAt}`,
    `tags: ${JSON.stringify(documentTags(document))}`,
    'source: AIEB',
    '---',
    '',
    `# ${title}`,
    '',
    document.body,
  ].join('\n');
};

const inboxFileName = (document: BookDocument) =>
  `${document.createdAt.slice(0, 10)}-${document.id.replace(/[^\w-]/g, '_')}.md`;

type InboxWriter = { writeText(path: string, body: string, contentType?: string): Promise<void> };

/** Uploads tagged notes changed since `exported` (id → updatedAt) and returns the new map. */
export const exportClaudeInbox = async (
  writer: InboxWriter,
  workspace: BookWorkspace,
  exported: Record<string, string>,
): Promise<Record<string, string>> => {
  const next = { ...exported };
  for (const document of workspace.documents) {
    if (!hasClaudeTag(document) || exported[document.id] === document.updatedAt) continue;
    await writer.writeText(
      `${CLAUDE_INBOX_DIR}/${inboxFileName(document)}`,
      buildClaudeInboxMarkdown(document),
      'text/markdown',
    );
    next[document.id] = document.updatedAt;
  }
  return next;
};

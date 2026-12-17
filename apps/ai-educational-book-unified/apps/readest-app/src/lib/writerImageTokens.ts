'use client';

const IMAGE_CACHE_KEY = 'aieb-writer-inline-images-v1';
const MAX_PERSISTED_IMAGES = 24;

const memoryImageMap = new Map<string, string>();
let hydratedFromStorage = false;

function hydrateFromStorage(): void {
  if (hydratedFromStorage || typeof window === 'undefined') return;
  hydratedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(IMAGE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.startsWith('data:image/')) {
          memoryImageMap.set(k, v);
        }
      }
    }
  } catch {
    // Ignore malformed storage
  }
}

function persistToStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(memoryImageMap.entries()).slice(-MAX_PERSISTED_IMAGES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) {
      obj[k] = v;
    }
    window.localStorage.setItem(IMAGE_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota exceeded; memoryImageMap still holds the full session images
  }
}

function hashString(input: string): string {
  let h = 0x811c9dc5;
  const step = input.length > 4096 ? Math.floor(input.length / 1024) : 1;
  for (let i = 0; i < input.length; i += step) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= input.length;
  return (h >>> 0).toString(36).padStart(7, '0');
}

export function registerInlineImage(dataUrl: string): string {
  hydrateFromStorage();
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;
  const id = `img_${hashString(trimmed)}`;
  if (memoryImageMap.get(id) !== trimmed) {
    memoryImageMap.set(id, trimmed);
    persistToStorage();
  }
  return `aieb-img://${id}`;
}

export function resolveImageUrl(src: string): string {
  hydrateFromStorage();
  const trimmed = src.trim();
  if (!trimmed.startsWith('aieb-img://')) return trimmed;
  const id = trimmed.slice('aieb-img://'.length);
  return memoryImageMap.get(id) ?? trimmed;
}

const DATA_IMAGE_MD_RE = /!\[([^\]]*)\]\((data:image\/[^)\s]+)\)/g;
const TOKEN_IMAGE_MD_RE = /!\[([^\]]*)\]\((aieb-img:\/\/[^)\s]+)\)/g;
const ANY_IMAGE_MD_RE = /!\[([^\]]*)\]\(((?:data:image\/|aieb-img:\/\/|https?:\/\/|blob:|asset:)[^)\s]+)\)/g;

export function compactImageTokens(markdown: string): string {
  if (!markdown || !markdown.includes('data:image/')) return markdown;
  return markdown.replace(DATA_IMAGE_MD_RE, (_full, alt: string, dataUrl: string) => {
    const token = registerInlineImage(dataUrl);
    return `![${alt}](${token})`;
  });
}

export function expandImageTokens(markdown: string): string {
  if (!markdown || !markdown.includes('aieb-img://')) return markdown;
  return markdown.replace(TOKEN_IMAGE_MD_RE, (full, alt: string, tokenUrl: string) => {
    const resolved = resolveImageUrl(tokenUrl);
    if (resolved === tokenUrl) return full;
    return `![${alt}](${resolved})`;
  });
}

export interface ExtractedWriterImage {
  id: string;
  alt: string;
  src: string;
  rawMatch: string;
  index: number;
}

export function extractMarkdownImages(markdown: string): ExtractedWriterImage[] {
  if (!markdown) return [];
  const results: ExtractedWriterImage[] = [];
  ANY_IMAGE_MD_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ANY_IMAGE_MD_RE.exec(markdown)) !== null) {
    const alt = (match[1] ?? '').trim() || '삽입된 이미지';
    const rawSrc = match[2] ?? '';
    const resolvedSrc = resolveImageUrl(rawSrc);
    results.push({
      id: `${match.index}_${hashString(rawSrc)}`,
      alt,
      src: resolvedSrc,
      rawMatch: match[0],
      index: match.index,
    });
  }
  return results;
}

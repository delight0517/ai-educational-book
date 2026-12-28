export interface MeaningCard {
  id: string;
  text: string;
  index: number;
  group: number;
}

const sentencePattern = /[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/gu;

function splitLongParagraph(paragraph: string, maxCardLength: number): string[] {
  if (paragraph.length <= maxCardLength) return [paragraph];

  const sentences = paragraph
    .match(sentencePattern)
    ?.map((sentence) => sentence.trim())
    .filter(Boolean) ?? [paragraph];
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxCardLength) {
      if (current) chunks.push(current);
      current = '';
      const words = sentence.split(/\s+/u);
      let part = '';
      for (const word of words) {
        const candidate = part ? `${part} ${word}` : word;
        if (candidate.length > maxCardLength && part) {
          chunks.push(part);
          part = word;
        } else {
          part = candidate;
        }
      }
      if (part) chunks.push(part);
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxCardLength && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function buildMeaningCards(text: string, maxCardLength = 280): MeaningCard[] {
  const normalized = text.replace(/\r\n?/gu, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n\s*\n/gu)
    .map((paragraph) =>
      paragraph
        .replace(/\s*\n\s*/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim(),
    )
    .filter(Boolean);
  const chunks = paragraphs.flatMap((paragraph) => splitLongParagraph(paragraph, maxCardLength));

  return chunks.map((cardText, index) => ({
    id: `bf-card-${index + 1}`,
    text: cardText,
    index,
    group: Math.floor(index / 3),
  }));
}

export function shuffleCards<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex]!, shuffled[index]!];
  }
  return shuffled;
}

import { prisma } from './prisma.js';

export interface LocalizedText {
  en: string;
  fr: string;
  ki: string;
}

export interface QuestionPayload {
  id: string;
  number: number;
  imagePath?: string | null;
  correctLetter: 'A' | 'B' | 'C' | 'D' | null;
  text: LocalizedText;
  options: { A: LocalizedText; B: LocalizedText; C: LocalizedText; D: LocalizedText };
  optionImages: { A: string | null; B: string | null; C: string | null; D: string | null };
}

const LANGS = ['EN', 'FR', 'KI'] as const;
type Lang = (typeof LANGS)[number];
type Field = 'text' | 'optionA' | 'optionB' | 'optionC' | 'optionD';

/**
 * Build trilingual question payloads (same shape the PC exam uses) for an
 * ordered list of question ids. Shared by the exam session builder and the
 * lesson practice quiz so both render questions identically.
 */
export async function buildQuestionPayloads(ids: string[]): Promise<QuestionPayload[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.question.findMany({
    where: { id: { in: ids } },
    include: { contents: true },
  });
  const byId = new Map(rows.map((q) => [q.id, q]));

  return ids.flatMap((id) => {
    const q = byId.get(id);
    if (!q) return [];
    const byLang = new Map(q.contents.map((c) => [c.lang as Lang, c]));
    const pick = (field: Field): LocalizedText => ({
      en: byLang.get('EN')?.[field] ?? byLang.get('FR')?.[field] ?? byLang.get('KI')?.[field] ?? '',
      fr: byLang.get('FR')?.[field] ?? byLang.get('EN')?.[field] ?? byLang.get('KI')?.[field] ?? '',
      ki: byLang.get('KI')?.[field] ?? byLang.get('EN')?.[field] ?? byLang.get('FR')?.[field] ?? '',
    });
    return [
      {
        id: q.id,
        number: q.number,
        imagePath: q.imagePath,
        correctLetter: (q.correctLetter as QuestionPayload['correctLetter']) ?? null,
        text: pick('text'),
        options: {
          A: pick('optionA'),
          B: pick('optionB'),
          C: pick('optionC'),
          D: pick('optionD'),
        },
        optionImages: {
          A: q.optionImageA,
          B: q.optionImageB,
          C: q.optionImageC,
          D: q.optionImageD,
        },
      },
    ];
  });
}
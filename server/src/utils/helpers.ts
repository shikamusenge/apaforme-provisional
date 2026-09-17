export type AnswerLetter = 'A' | 'B' | 'C' | 'D';
export type Language = 'KI' | 'EN' | 'FR';

export const LANGUAGES: Language[] = ['KI', 'EN', 'FR'];

/** Which of the four option fields holds the correct answer. */
export function letterToOption(letter: AnswerLetter): 'optionA' | 'optionB' | 'optionC' | 'optionD' {
  return `option${letter}` as const;
}

/** Pick N questions randomly without replacement. */
export function sampleQuestions<T>(items: T[], count: number): T[] {
  if (count >= items.length) return [...items];
  const pool = [...items];
  const picked: T[] = [];
  while (picked.length < count) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(...pool.splice(idx, 1));
  }
  return picked;
}

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function toLanguage(value: string): Language {
  const v = value.toUpperCase();
  if (v === 'EN' || v === 'FR' || v === 'KI') return v as Language;
  return 'EN';
}

export function answerLetterOf(value: string): AnswerLetter | undefined {
  const v = value.trim().toUpperCase();
  if (v === 'A' || v === 'B' || v === 'C' || v === 'D') return v as AnswerLetter;
  return undefined;
}
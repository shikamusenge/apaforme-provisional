import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './errors.js';

// Admin-uploaded question images live under /uploads/questions/ (served by the
// app's static middleware). Files we created are deleted when replaced/removed;
// imported images shipped with the app (e.g. client/public) are left alone.
export const QUESTION_IMAGE_PREFIX = '/uploads/questions/';
export const QUESTION_IMAGE_DIR = path.join(process.cwd(), 'uploads', 'questions');

// All image-bearing columns (main figure + per-option illustrations).
export const IMAGE_COLUMNS = ['imagePath', 'optionImageA', 'optionImageB', 'optionImageC', 'optionImageD'] as const;
export type ImageColumn = (typeof IMAGE_COLUMNS)[number];

export const IMAGE_COLUMN_SELECT = Object.fromEntries(
  IMAGE_COLUMNS.map((c) => [c, true]),
) as Record<ImageColumn, boolean>;

export const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;
export type OptionLetter = (typeof OPTION_LETTERS)[number];

export const optionField = (l: OptionLetter) => `option${l}` as const;

/** Delete an image we uploaded. Anything outside /uploads/questions is left alone. */
export function removeManagedImage(p?: string | null): void {
  if (!p || !p.startsWith(QUESTION_IMAGE_PREFIX)) return;
  const abs = path.join(process.cwd(), p.replace(/^\//, ''));
  fs.unlink(abs, () => {
    /* best-effort */
  });
}

/**
 * Every option must be answerable: non-empty text or an illustration. Text may
 * be blank when the option carries an image instead, which is why this is a
 * cross-field check rather than part of the per-language schema.
 */
export function assertOptionsRenderable(
  contents: { optionA: string; optionB: string; optionC: string; optionD: string }[],
  images: Partial<Record<ImageColumn, string | null | undefined>>,
): void {
  for (const c of contents) {
    for (const l of OPTION_LETTERS) {
      if (!c[optionField(l)].trim() && !images[`optionImage${l}` as ImageColumn]) {
        throw new AppError(400, `Option ${l} needs text or an image.`);
      }
    }
  }
}

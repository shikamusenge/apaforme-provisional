import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../lib/prisma.js';

/**
 * Loads data/questions.json (produced by scripts/pdf_extractor.py) into MySQL/SQLite.
 *
 * Expected shape:
 * {
 *   "questions": [
 *     {
 *       "number": 1,
 *       "pattern": "A",
 *       "category": "Signs",
 *       "image": "images/q001.png",       // optional
 *       "langs": {
 *         "en": { "text": "...", "optionA": "...", "optionB": "...", "optionC": "...", "optionD": "..." },
 *         "fr": { "text": "...", ... },
 *         "ki": { "text": "...", ... }
 *       },
 *       "answer": "A"
 *     }
 *   ]
 * }
 */

const DATA_CANDIDATES = [
  path.join(process.cwd(), '..', '..', 'data', 'questions.json'),
  path.join(process.cwd(), '..', 'data', 'questions.json'),
  path.join(process.cwd(), 'data', 'questions.json'),
];
const LANGS = ['en', 'fr', 'ki'] as const;

async function main() {
  const file = DATA_CANDIDATES.find((p) => fs.existsSync(p));
  if (!file) {
    console.error(`Data file not found (tried:\n  ${DATA_CANDIDATES.join('\n  ')})`);
    console.error('Run scripts/pdf_extractor.py first, or provide data/questions.json.');
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const questions: unknown[] = Array.isArray(raw.questions) ? raw.questions : raw;

  // Data dir root (the dir that contains data/)
  const projectRoot = path.resolve(path.dirname(file), '..');

  function copyImageToUploads(imageRef: string, number: number): string | null {
    const sourceCandidates = [
      path.join(projectRoot, 'data', imageRef),
      path.join(projectRoot, 'data', 'images', path.basename(imageRef)),
      imageRef,
    ];
    const source = sourceCandidates.find((p) => fs.existsSync(p));
    if (!source) {
      console.warn(`[import] question ${number}: image not found "${imageRef}"`);
      return null;
    }
    const destDir = path.join(process.cwd(), 'uploads', 'questions');
    fs.mkdirSync(destDir, { recursive: true });
    const destName = `q${String(number).padStart(4, '0')}${path.extname(source)}`;
    const dest = path.join(destDir, destName);
    fs.copyFileSync(source, dest);
    return `/uploads/questions/${destName}`;
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let withImages = 0;

  for (const q of questions as Array<Record<string, unknown>>) {
    const number = Number(q.number);
    if (!Number.isInteger(number) || number < 1) {
      skipped++;
      continue;
    }

    const answer = String(q.answer ?? '').trim().toUpperCase();
    const correctLetter = ['A', 'B', 'C', 'D'].includes(answer) ? (answer as 'A' | 'B' | 'C' | 'D') : null;
    if (!correctLetter) {
      console.warn(`[note] question ${number}: no answer in source; imported with null answer`);
    }

    const langs = (q.langs ?? q.contents) as Record<string, { text?: string; optionA?: string; optionB?: string; optionC?: string; optionD?: string }>;
    const contents = LANGS
      .map((l) => {
        const c = langs?.[l];
        if (!c) return null;
        return {
          lang: l.toUpperCase(),
          text: c.text ?? '',
          optionA: c.optionA ?? '',
          optionB: c.optionB ?? '',
          optionC: c.optionC ?? '',
          optionD: c.optionD ?? '',
        };
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c && c.text));

    if (contents.length === 0) {
      skipped++;
      continue;
    }

    const imagePath = q.image
      ? copyImageToUploads(String(q.image).replace(/\\/g, '/'), number)
      : null;
    if (imagePath) withImages++;

    const data = {
      number,
      pattern: q.pattern ? String(q.pattern).trim() : null,
      category: q.category ? String(q.category).trim() : null,
      imagePath,
      correctLetter,
    };

    const existing = await prisma.question.findUnique({ where: { number } });
    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.question.update({ where: { id: existing.id }, data });
        await tx.questionContent.deleteMany({ where: { questionId: existing.id } });
        await tx.questionContent.createMany({
          data: contents.map((c) => ({ ...c, questionId: existing.id })),
        });
      });
      updated++;
    } else {
      await prisma.question.create({
        data: {
          ...data,
          contents: { create: contents },
        },
      });
      created++;
    }
  }

  console.log(`[import] created=${created} updated=${updated} skipped=${skipped} withImages=${withImages}`);
  console.log(`[import] Done. Total in DB: ${await prisma.question.count()}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
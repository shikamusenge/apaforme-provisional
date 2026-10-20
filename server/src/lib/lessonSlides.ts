import path from 'node:path';
import { prisma } from './prisma.js';
import { convertPresentationToPdf } from './slides.js';
import { AppError } from './errors.js';

/** Prefix of lesson assets under the uploads root (must match lessonRoutes). */
const ASSET_PREFIX = '/uploads/lessons/';

/**
 * Converting one file takes seconds (LibreOffice/PowerPoint), so identical
 * requests for the same block are collapsed onto a single run.
 */
const inFlight = new Map<string, Promise<SlidesDto>>();
/** Blocks whose conversion already failed on this server: do not retry forever. */
const gaveUp = new Set<string>();

export interface SlidesDto {
  presentationPath: string;
  presentationPdfPath: string | null;
}

/**
 * The slide deck of one lesson block, converting the .ppt/.pptx to PDF on the
 * spot when it was not converted at upload time (converter installed later,
 * upload done on another machine…). Readers get an inline preview instead of a
 * file download.
 */
export async function ensureBlockSlides(lessonId: string, blockId: string): Promise<SlidesDto> {
  const block = await prisma.lessonBlock.findFirst({
    where: { id: blockId, lessonId },
    select: { presentationPath: true, presentationPdfPath: true },
  });
  if (!block || !block.presentationPath) throw new AppError(404, 'This block has no presentation.');
  if (block.presentationPdfPath) return block as SlidesDto;

  const key = `${lessonId}:${blockId}`;
  if (gaveUp.has(key)) return { presentationPath: block.presentationPath, presentationPdfPath: null };

  const running = inFlight.get(key);
  if (running) return running;

  const run = (async (): Promise<SlidesDto> => {
    try {
      const abs = path.join(process.cwd(), block.presentationPath!.replace(/^\//, ''));
      const pdfAbs = await convertPresentationToPdf(abs);
      const pdfUrl = pdfAbs ? `${ASSET_PREFIX}${path.basename(pdfAbs)}` : null;
      if (pdfUrl) {
        await prisma.lessonBlock.update({ where: { id: blockId }, data: { presentationPdfPath: pdfUrl } });
      } else {
        gaveUp.add(key); // no converter available — stop retrying until the server restarts
      }
      return { presentationPath: block.presentationPath!, presentationPdfPath: pdfUrl };
    } catch {
      gaveUp.add(key);
      return { presentationPath: block.presentationPath!, presentationPdfPath: null };
    }
  })();

  inFlight.set(key, run);
  try {
    return await run;
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Kick off the conversion without waiting for it, so a lesson page that finds a
 * missing PDF fixes itself for the next visit instead of blocking the reader.
 */
export function kickBlockSlides(lessonId: string, blockId: string): void {
  void ensureBlockSlides(lessonId, blockId).catch(() => undefined);
}

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';

/**
 * Renders a block's PowerPoint file as a slide deck right on the page. The
 * server keeps a PDF next to the .ppt; when it is missing (converted later, or
 * the converter only just became available) it is asked to produce it on the
 * spot, so the reader previews the slides instead of downloading a file.
 */
export default function PresenterView({
  presentationPath,
  presentationPdfPath,
  resolve,
}: {
  presentationPath?: string | null;
  presentationPdfPath?: string | null;
  /** Ask the server for (and convert if needed) the PDF preview of this block. */
  resolve?: () => Promise<{ presentationPath: string; presentationPdfPath: string | null } | null>;
}) {
  const { t } = useI18n();
  const viewerRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  /** PDF produced on demand (not present in the lesson payload). */
  const [lazyPdf, setLazyPdf] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  useEffect(() => {
    const onFsChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // No PDF in the lesson payload yet: let the server convert it once, then use it.
  useEffect(() => {
    if (presentationPdfPath || lazyPdf || !resolve || !presentationPath) return;
    let alive = true;
    setConverting(true);
    resolve()
      .then((data) => {
        if (alive && data?.presentationPdfPath) {
          setLazyPdf(data.presentationPdfPath);
          setFrameLoaded(false);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setConverting(false);
      });
    return () => {
      alive = false;
    };
  }, [presentationPath, presentationPdfPath, lazyPdf, resolve]);

  if (!presentationPath) return null;

  const fileName = presentationPath.split('/').pop() ?? 'presentation';
  const pdfPath = presentationPdfPath ?? lazyPdf;
  const hasPdf = Boolean(pdfPath);
  const previewSrc = hasPdf ? `${pdfPath}#view=FitH&toolbar=1&navpanes=0` : null;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (viewerRef.current) await viewerRef.current.requestFullscreen();
    } catch {
      /* the browser refused full screen — the plain viewer still works */
    }
  };

  const chip =
    'inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-700 transition-colors';

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="h-6 w-6 shrink-0 rounded-md bg-gradient-to-br from-brand-500 to-brand-700 text-white flex items-center justify-center text-[11px] font-black">
          ▦
        </span>
        <span className="text-xs font-bold text-gray-800">{t('lesson.slidesTitle')}</span>
        <span className="text-[10px] text-gray-400 truncate hidden sm:inline">· {fileName}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {hasPdf && (
            <button type="button" onClick={() => void toggleFullscreen()} className={chip}>
              {fullscreen ? `⤡ ${t('lesson.exitPresent')}` : `⛶ ${t('lesson.present')}`}
            </button>
          )}
          {hasPdf && (
            <a href={previewSrc!} target="_blank" rel="noreferrer" className={chip}>
              ↗ {t('lesson.openPresentation')}
            </a>
          )}
          <a href={presentationPath} download className={chip}>
            ⭳ {t('lesson.download')}
          </a>
        </div>
      </div>

      {hasPdf ? (
        <div
          ref={viewerRef}
          className="slide-viewer relative rounded-xl border border-slate-300 overflow-hidden bg-slate-900 shadow-sm"
        >
          {!frameLoaded && (
            <div className="absolute inset-0 flex items-center justify-center text-slate-300 text-xs">
              {t('common.loading')}
            </div>
          )}
          <iframe
            key={pdfPath}
            src={previewSrc!}
            title={fileName}
            onLoad={() => setFrameLoaded(true)}
            className="w-full aspect-[4/3] bg-white"
          />
        </div>
      ) : (
        <div className="card p-5 flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center text-2xl shrink-0">
            {converting ? '⏳' : '📑'}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800 truncate">{fileName}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {converting ? t('lesson.preparingSlides') : t('lesson.presentationUnavailable')}
            </p>
          </div>
          {converting ? (
            <span className="ml-auto text-[11px] font-semibold text-brand-700 shrink-0">{t('common.loading')}…</span>
          ) : (
            <a
              href={presentationPath}
              target="_blank"
              rel="noreferrer"
              className="btn-primary text-xs ml-auto shrink-0"
            >
              {t('lesson.openPresentation')}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

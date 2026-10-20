// Convert a PowerPoint file to PDF so it can be read in the browser.
// Tries LibreOffice first (portable, cross-platform); falls back to the
// PowerPoint COM automation on Windows. Returns null when no converter is
// available — callers keep the original file and fall back to a download link.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

const PRESENTATION_EXT = /\.(ppt|pptx)$/i;

async function hasOnPath(cmd: string): Promise<string | null> {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  try {
    const { stdout } = await exec(probe, [cmd]);
    return stdout.split(/\r?\n/)[0]?.trim() || null;
  } catch {
    return null;
  }
}

/** Convert a .ppt/.pptx into a PDF written next to it. Returns the pdf path or null. */
export async function convertPresentationToPdf(inputAbs: string): Promise<string | null> {
  if (!PRESENTATION_EXT.test(path.extname(inputAbs))) return null;
  if (!fs.existsSync(inputAbs)) return null;

  const outDir = path.dirname(inputAbs);
  const outBase = path.basename(inputAbs, path.extname(inputAbs));
  const pdfAbs = path.join(outDir, `${outBase}.pdf`);

  const soffice = await hasOnPath('soffice');
  if (soffice) {
    try {
      await exec(soffice, ['--headless', '--convert-to', 'pdf', '--outdir', outDir, inputAbs], { timeout: 120000 });
      if (fs.existsSync(pdfAbs)) return pdfAbs;
    } catch {
      /* try the next converter */
    }
  }

  if (process.platform === 'win32') {
    try {
      const ps = `
$ErrorActionPreference = 'Stop'
$src = '${inputAbs.replace(/'/g, "''")}'
$out = '${pdfAbs.replace(/'/g, "''")}'
$p = New-Object -ComObject PowerPoint.Application
try {
  $pres = $p.Presentations.Open($src, $true, $false, $false)
  $pres.SaveAs($out, 32)
  $pres.Close()
} finally {
  $p.Quit()
}`;
      await exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 180000 });
      if (fs.existsSync(pdfAbs)) return pdfAbs;
    } catch {
      /* no converter available */
    }
  }

  return null;
}
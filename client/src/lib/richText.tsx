import type { ReactNode } from 'react';

const HEADING_RE = /^(#{1,6})\s+(.*)$/;

/** Markdown-style level of a line/text ("## Title" → 2), or null when absent. */
export function headingLevel(text: string | null | undefined): number | null {
  if (!text) return null;
  const m = HEADING_RE.exec(text.trim());
  return m ? m[1].length : null;
}

/** Text without a leading "#{1,6} " prefix. */
export function stripHeading(text: string | null | undefined): string {
  if (!text) return '';
  const m = HEADING_RE.exec(text.trim());
  return (m ? m[2] : text).trim();
}

const HEADING_CLASS: Record<number, string> = {
  1: 'text-2xl font-bold',
  2: 'text-xl font-bold',
  3: 'text-lg font-bold',
  4: 'text-base font-bold',
  5: 'text-sm font-bold uppercase tracking-wide',
  6: 'text-xs font-bold uppercase tracking-wide text-gray-500',
};

export function headingClass(level: number): string {
  return HEADING_CLASS[level] ?? HEADING_CLASS[2];
}

/**
 * A single block heading. When the text carries a "# "–"###### " prefix the
 * matching h1–h6 element and size are used; otherwise `defaultClassName` keeps
 * the current look (h2 by default).
 */
export function Heading({
  text,
  fallback = '',
  defaultLevel = 2,
  defaultClassName = 'text-lg font-bold',
  className = '',
  children,
}: {
  text: string | null | undefined;
  fallback?: string;
  defaultLevel?: number;
  defaultClassName?: string;
  className?: string;
  children?: ReactNode;
}) {
  const explicit = headingLevel(text);
  const display = stripHeading(text) || fallback;
  if (!display && !children) return null;
  const Tag = (`h${explicit ?? defaultLevel}`) as keyof JSX.IntrinsicElements;
  return (
    <Tag className={`${explicit ? headingClass(explicit) : defaultClassName} ${className}`.trim()}>
      {children}
      {display}
    </Tag>
  );
}

/**
 * Renders a body text where lines starting with "#{1,6} " become real
 * h1–h6 headings; every other line keeps the current pre-line behaviour.
 * Output is React text nodes only — no HTML injection.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const nodes: ReactNode[] = [];
  let buffer: string[] = [];

  const flush = (key: number) => {
    if (buffer.length === 0) return;
    nodes.push(
      <div key={`p-${key}`} className={className}>
        {buffer.join('\n')}
      </div>,
    );
    buffer = [];
  };

  text.split('\n').forEach((line, i) => {
    const m = HEADING_RE.exec(line.trim());
    if (m) {
      flush(i);
      const level = m[1].length;
      const Tag = (`h${level}`) as keyof JSX.IntrinsicElements;
      nodes.push(
        <Tag key={`h-${i}`} className={`${headingClass(level)} text-gray-900 mt-4 mb-1.5 first:mt-0`}>
          {m[2]}
        </Tag>,
      );
    } else {
      buffer.push(line);
    }
  });
  flush(text.length);

  return <>{nodes}</>;
}

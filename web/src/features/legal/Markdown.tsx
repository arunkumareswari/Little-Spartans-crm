import { Fragment, type ReactNode } from 'react';

/**
 * Minimal, safe Markdown for legal text: headings, bullet lists, paragraphs and **bold**.
 * Everything is rendered as React text nodes (never as HTML), so content cannot inject markup.
 */
export function Markdown({ source }: { source: string }) {
  const blocks = source.trim().split(/\n{2,}/);
  return (
    <div className="space-y-3 text-slate-800">
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ''))}</li>)}
            </ul>
          );
        }
        const heading = /^(#{1,3})\s+(.*)$/.exec(block);
        if (heading) {
          const level = heading[1]!.length;
          const cls = level === 1 ? 'text-xl font-bold' : 'text-lg font-bold';
          return <p key={i} role="heading" aria-level={level + 1} className={`${cls} text-navy-900`}>{inline(heading[2]!)}</p>;
        }
        return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>)}</p>;
      })}
    </div>
  );
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

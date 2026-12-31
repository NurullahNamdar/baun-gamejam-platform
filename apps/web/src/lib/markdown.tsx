import { Fragment, type ReactNode } from 'react';

/** Küçük ve güvenli Markdown alt kümesi: paragraf, liste, başlık, kalın, kod ve http(s) bağlantısı. HTML hiçbir zaman yorumlanmaz. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.length > 2) return <code key={i} className="rounded bg-surface-2 px-1.5 py-0.5 text-[0.9em]">{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    const href = link?.[2] ?? (/^https?:\/\//.test(part) ? part : null);
    return href ? <a key={i} href={href} rel="noopener noreferrer nofollow" target="_blank" className="text-link underline underline-offset-2">{link?.[1] ?? part}</a> : <Fragment key={i}>{part}</Fragment>;
  });
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`space-y-3 leading-relaxed ${className}`}>
      {text.split(/\n{2,}/).filter((b) => b.trim()).map((block, i) => {
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-*] /.test(l))) return <ul key={i} className="list-disc space-y-1.5 pl-5">{lines.map((l, k) => <li key={k}>{inline(l.replace(/^\s*[-*] /, ''))}</li>)}</ul>;
        const heading = /^#{1,3} (.+)$/.exec(block);
        if (heading) return <h3 key={i} className="text-lg font-semibold">{inline(heading[1]!)}</h3>;
        return <p key={i}>{lines.map((l, k) => <Fragment key={k}>{k > 0 && <br />}{inline(l)}</Fragment>)}</p>;
      })}
    </div>
  );
}

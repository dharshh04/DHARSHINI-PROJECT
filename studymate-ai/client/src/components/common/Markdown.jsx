import { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/utils/cn';

function CodeBlock({ children, className }) {
  const [copied, setCopied] = useState(false);
  const lang = /language-(\w+)/.exec(className || '')?.[1];
  const text = String(children).replace(/\n$/, '');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div className="group relative">
      <div className="text-muted-foreground flex items-center justify-between rounded-t-xl border border-b-0 bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800/80">
        <span className="font-mono">{lang || 'code'}</span>
        <button type="button" onClick={copy} className="hover:text-foreground inline-flex cursor-pointer items-center gap-1" aria-label="Copy code">
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="mt-0! rounded-t-none!">
        <code className={className}>{text}</code>
      </pre>
    </div>
  );
}

const components = {
  code({ className, children, ...props }) {
    const isBlock = /language-/.test(className || '') || String(children).includes('\n');
    if (isBlock) return <CodeBlock className={className}>{children}</CodeBlock>;
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  },
  pre: ({ children }) => <>{children}</>,
  a: ({ children, ...props }) => (
    <a {...props} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
};

const CITATION_LIKE = /^\s*\d+(\s*,\s*\d+)*\s*$/;

/**
 * Models often write LaTeX as \[ … \] and \( … \), which remark-math does not parse (it reads $$ … $$ and $ … $).
 * Convert them outside code so the maths renders instead of showing raw backslashes. Escaped citations like \[1\] stay as text.
 */
function normalizeMathDelimiters(text) {
  return text
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (whole, math) => (CITATION_LIKE.test(math) ? whole : `\n$$\n${math.trim()}\n$$\n`))
            .replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => `$${math.trim()}$`)
    )
    .join('');
}

/** Renders AI Markdown with GFM tables, LaTeX math (KaTeX) and copyable code blocks. */
export const Markdown = memo(function Markdown({ children, className }) {
  return (
    <div className={cn('prose-ai', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
        {normalizeMathDelimiters(children || '')}
      </ReactMarkdown>
    </div>
  );
});

export function CopyButton({ text, className, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cn('text-muted-foreground hover:bg-muted hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors', className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* ignore */
        }
      }}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

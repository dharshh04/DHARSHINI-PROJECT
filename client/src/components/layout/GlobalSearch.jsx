import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { Dialog as D } from 'radix-ui';
import { Search, BookOpen, Layers, Hash, FileText, ClipboardCheck, Target, GraduationCap, Loader2, CornerDownLeft } from 'lucide-react';
import { searchApi } from '@/services';
import { useDebounce, useHotkey } from '@/hooks';
import { NAV_ITEMS } from './nav';
import { cn } from '@/utils/cn';

const TYPE_ICON = { subject: BookOpen, chapter: Layers, topic: Hash, document: FileText, quiz: ClipboardCheck, goal: Target, exam: GraduationCap };
const TYPE_LABEL = { subject: 'Subjects', chapter: 'Chapters', topic: 'Topics', document: 'Documents', quiz: 'Quizzes', goal: 'Goals', exam: 'Exams' };

export function GlobalSearch({ className }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const term = useDebounce(q.trim(), 250);
  const navigate = useNavigate();
  useHotkey('mod+k', () => setOpen((o) => !o));

  const results = useQuery({
    queryKey: ['search', term],
    queryFn: () => searchApi.search(term),
    enabled: open && term.length >= 2,
    staleTime: 15_000,
  });

  const go = (to) => {
    setOpen(false);
    setQ('');
    navigate(to);
  };

  const groups = (results.data ?? []).reduce((acc, r) => {
    (acc[r.type] ??= []).push(r);
    return acc;
  }, {});
  const pages = NAV_ITEMS.filter((i) => !term || i.label.toLowerCase().includes(term.toLowerCase()));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'bg-muted/70 text-muted-foreground hover:bg-muted focus-visible:ring-ring/40 flex h-10 w-full max-w-md cursor-pointer items-center gap-2 rounded-xl border border-transparent px-3 text-sm transition-colors outline-none focus-visible:ring-[3px]',
          className
        )}
        aria-label="Search (Ctrl+K)"
      >
        <Search className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">
          <span className="sm:hidden">Search…</span>
          <span className="hidden sm:inline">Search subjects, topics, notes…</span>
        </span>
        <kbd className="bg-card hidden rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium sm:inline">Ctrl K</kbd>
      </button>

      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="data-[state=open]:animate-in data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
          <D.Content className="bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border shadow-[var(--shadow-lift)]">
            <D.Title className="sr-only">Search</D.Title>
            <D.Description className="sr-only">Search your subjects, topics, documents, quizzes, goals and exams</D.Description>
            <Command shouldFilter={false} label="Global search" className="flex flex-col">
              <div className="flex items-center gap-2 border-b px-4">
                <Search className="text-muted-foreground size-4 shrink-0" />
                <Command.Input value={q} onValueChange={setQ} autoFocus placeholder="Search or jump to a page…" className="placeholder:text-muted-foreground h-14 flex-1 bg-transparent text-sm outline-none" />
                {results.isFetching && <Loader2 className="text-muted-foreground size-4 animate-spin" />}
              </div>
              <Command.List className="scrollbar-thin max-h-[min(60vh,420px)] overflow-y-auto p-2">
                {term.length >= 2 && results.isSuccess && results.data.length === 0 && pages.length === 0 && (
                  <Command.Empty className="text-muted-foreground py-10 text-center text-sm">No results for “{term}”.</Command.Empty>
                )}
                {results.isError && <p className="text-destructive-foreground px-3 py-6 text-center text-sm">Search failed. Please try again.</p>}
                {Object.entries(groups).map(([type, items]) => (
                  <Command.Group key={type} heading={TYPE_LABEL[type]} className="[&_[cmdk-group-heading]]:text-muted-foreground mb-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold">
                    {items.map((r) => {
                      const Icon = TYPE_ICON[r.type] ?? Search;
                      return (
                        <SearchItem key={`${r.type}-${r.id}`} value={`${r.type}-${r.id}`} onSelect={() => go(r.link)}>
                          <Icon className="text-muted-foreground size-4" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{r.title}</span>
                            <span className="text-muted-foreground block truncate text-xs">{r.subtitle}</span>
                          </span>
                        </SearchItem>
                      );
                    })}
                  </Command.Group>
                ))}
                {pages.length > 0 && (
                  <Command.Group heading="Pages" className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold">
                    {pages.map((p) => (
                      <SearchItem key={p.to} value={`page-${p.to}`} onSelect={() => go(p.to)}>
                        <p.icon className="text-muted-foreground size-4" />
                        <span className="flex-1">{p.label}</span>
                      </SearchItem>
                    ))}
                  </Command.Group>
                )}
              </Command.List>
              <div className="text-muted-foreground flex items-center gap-3 border-t px-4 py-2 text-xs">
                <span className="inline-flex items-center gap-1">
                  <CornerDownLeft className="size-3" /> to open
                </span>
                <span>Esc to close</span>
                {term.length > 0 && term.length < 2 && <span className="ml-auto">Type at least 2 characters</span>}
              </div>
            </Command>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}

function SearchItem({ children, ...props }) {
  return (
    <Command.Item className="data-[selected=true]:bg-muted flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm outline-none" {...props}>
      {children}
    </Command.Item>
  );
}

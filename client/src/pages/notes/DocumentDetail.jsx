import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, BookmarkPlus, Bot, Download, Eraser, FileText, Layers, MessageSquareText, Quote, RefreshCw, Send, Sparkles, Trash2, UserRound, AlertTriangle, Info, RotateCw, ClipboardCheck } from 'lucide-react';
import { documentsApi, revisionApi } from '@/services';
import { getErrorMessage, getErrorCode } from '@/services/api';
import { useApiMutation } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger, Skeleton } from '@/components/ui/controls';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menu';
import { EmptyState, ErrorState, Notice, PageSkeleton } from '@/components/common/states';
import { SubjectTag } from '@/components/common/display';
import { Markdown, CopyButton } from '@/components/common/Markdown';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { useCrumbLabel } from '@/components/layout/crumbs';
import { NOTE_TYPES } from '@/utils/constants';
import { formatBytes, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

function FlipCard({ card }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button type="button" onClick={() => setFlipped((f) => !f)} className="group h-44 cursor-pointer [perspective:1000px]" aria-label={flipped ? `Answer: ${card.back}` : `Question: ${card.front}. Click to reveal the answer`}>
      <div className={cn('relative size-full transition-transform duration-500 [transform-style:preserve-3d]', flipped && '[transform:rotateY(180deg)]')}>
        <div className="bg-card absolute inset-0 flex flex-col rounded-2xl border p-4 text-left [backface-visibility:hidden]">
          <span className="text-primary text-[11px] font-semibold tracking-wide uppercase">Question</span>
          <p className="mt-2 line-clamp-5 text-sm font-medium">{card.front}</p>
          <span className="text-muted-foreground mt-auto text-[11px]">Click to flip</span>
        </div>
        <div className="from-primary/8 to-violet/10 absolute inset-0 flex flex-col rounded-2xl border bg-gradient-to-br p-4 text-left [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <span className="text-violet text-[11px] font-semibold tracking-wide uppercase">Answer</span>
          <p className="scrollbar-thin mt-2 overflow-y-auto text-sm">{card.back}</p>
        </div>
      </div>
    </button>
  );
}

function NotesTab({ doc }) {
  const qc = useQueryClient();
  const [type, setType] = useState(doc.notesGenerated?.[0] ?? 'SHORT_SUMMARY');
  const cached = doc.generatedNotes?.[type];
  const [results, setResults] = useState({});
  const result = results[type] ?? (cached ? { type, ...cached, cached: true } : null);
  const [saved, setSaved] = useState(false);

  const generate = useApiMutation(({ t, regenerate }) => documentsApi.notes(doc.id, t, regenerate), {
    error: false,
    onSuccess: (data) => {
      setResults((r) => ({ ...r, [data.type]: data }));
      setSaved(false);
      qc.invalidateQueries({ queryKey: ['documents'] });
    },
  });
  const saveCards = useApiMutation((cards) => revisionApi.createCards({ cards: cards.map((c) => ({ front: c.front, back: c.back, subjectId: doc.subjectId, documentId: doc.id, source: 'AI_DOCUMENT' })) }), {
    invalidate: ['revision', 'analytics'],
    success: (res) => res.message || 'Flashcards added to your revision deck',
    onSuccess: () => setSaved(true),
  });

  const label = NOTE_TYPES.find((n) => n.value === type)?.label;
  const pendingThis = generate.isPending && generate.variables?.t === type;
  const errorThis = generate.isError && generate.variables?.t === type;

  return (
    <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
      <Card className="h-fit p-2">
        <ul className="space-y-0.5" role="listbox" aria-label="Note type">
          {NOTE_TYPES.map((n) => {
            const has = Boolean(results[n.value] || doc.generatedNotes?.[n.value]);
            return (
              <li key={n.value}>
                <button type="button" role="option" aria-selected={type === n.value} onClick={() => setType(n.value)} className={cn('flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors', type === n.value ? 'bg-sidebar-active text-sidebar-active-foreground font-semibold' : 'hover:bg-muted')}>
                  {n.label}
                  {has && <span className="bg-success size-1.5 rounded-full" aria-label="generated" />}
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="min-w-0">
        <CardHeaderRow
          icon={type === 'FLASHCARDS' ? Layers : Sparkles}
          title={label}
          description={result ? `Generated ${timeAgo(result.createdAt)}${result.cached ? ' · saved' : ''}` : 'Not generated yet'}
          actions={
            result ? (
              <>
                {result.content && <CopyButton text={result.content} />}
                <Button variant="outline" size="sm" onClick={() => generate.mutate({ t: type, regenerate: true })} loading={pendingThis}>
                  {!pendingThis && <RefreshCw />} Regenerate
                </Button>
              </>
            ) : null
          }
        />
        <CardContent>
          {pendingThis ? (
            <div className="space-y-3" role="status" aria-label="Generating">
              <p className="text-muted-foreground flex items-center gap-2 text-sm">
                <Sparkles className="text-primary size-4 animate-pulse" /> Reading your document and writing {label.toLowerCase()}…
              </p>
              {[90, 75, 82, 60, 70].map((w, i) => (
                <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />
              ))}
            </div>
          ) : errorThis ? (
            <Notice tone="danger" icon={AlertTriangle} title={getErrorCode(generate.error) === 'AI_NOT_CONFIGURED' ? 'AI is not configured' : 'Could not generate notes'} action={<Button size="sm" variant="outline" onClick={() => generate.mutate({ t: type, regenerate: Boolean(result) })}>Try again</Button>}>
              {getErrorMessage(generate.error)}
            </Notice>
          ) : !result ? (
            <EmptyState
              compact
              icon={Sparkles}
              title={`Create ${label.toLowerCase()}`}
              description="Generated from this document’s text only. Results are saved so you can come back to them."
              action={
                <Button variant="gradient" onClick={() => generate.mutate({ t: type, regenerate: false })}>
                  <Sparkles /> Generate
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {result.truncated && (
                <Notice tone="info" icon={Info}>
                  This document is long — about {result.coverage}% of it (sampled evenly from start to end) fit into one AI request. Use “Ask the document” for specific sections.
                </Notice>
              )}
              {result.cards ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-muted-foreground text-sm">{result.cards.length} cards — click a card to flip it.</p>
                    <Button size="sm" variant={saved ? 'outline' : 'default'} disabled={saved} loading={saveCards.isPending} onClick={() => saveCards.mutate(result.cards)}>
                      {!saveCards.isPending && <BookmarkPlus />} {saved ? 'Saved to revision' : 'Save all to revision deck'}
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {result.cards.map((c, i) => (
                      <FlipCard key={i} card={c} />
                    ))}
                  </div>
                </>
              ) : (
                <Markdown>{result.content}</Markdown>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SourcesPopover({ sources }) {
  if (!sources?.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs">
          <Quote className="size-3.5" /> {sources.length} source{sources.length > 1 ? 's' : ''}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(420px,calc(100vw-2rem))]">
        <p className="mb-2 text-sm font-semibold">Excerpts used for this answer</p>
        <ol className="scrollbar-thin max-h-80 space-y-2 overflow-y-auto">
          {sources.map((s) => (
            <li key={s.ref} className="bg-muted/50 rounded-lg p-2.5 text-xs">
              <span className="text-primary font-semibold">[{s.ref}]</span> <span className="text-muted-foreground">{s.preview}…</span>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  );
}

function AskTab({ doc }) {
  const qc = useQueryClient();
  const key = ['documents', doc.id, 'conversation'];
  const q = useQuery({ queryKey: key, queryFn: () => documentsApi.conversation(doc.id) });
  const [text, setText] = useState('');
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const confirm = useConfirm();
  const endRef = useRef(null);
  const ask = useApiMutation((question) => documentsApi.ask(doc.id, question), {
    error: false,
    onSuccess: (data) => {
      setPending(null);
      qc.setQueryData(key, (old = []) => [...old, data.userMessage, data.reply]);
    },
    onError: (err, question) => {
      setPending(null);
      setError(getErrorMessage(err));
      setText(question);
      qc.invalidateQueries({ queryKey: key });
    },
  });
  const clear = useApiMutation(() => documentsApi.clearConversation(doc.id), { success: 'Chat cleared', onSuccess: () => qc.setQueryData(key, []) });
  const messages = [...(q.data ?? []), ...(pending ? [{ id: 'p', role: 'USER', content: pending }] : [])];
  // Block body on purpose: scrollIntoView returns a Promise in current Chrome, and an effect must not return one.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const submit = (value = text) => {
    const question = value.trim();
    if (question.length < 2 || ask.isPending) return;
    setError('');
    setPending(question);
    setText('');
    ask.mutate(question);
  };

  return (
    <Card className="flex min-h-[520px] flex-col">
      <CardHeaderRow
        icon={MessageSquareText}
        title="Ask the document"
        description="Answers come from the most relevant passages of this file, with numbered citations."
        actions={
          messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => confirm.ask({ title: 'Clear this chat?', description: 'All questions and answers for this document are removed.', confirmLabel: 'Clear', onConfirm: () => clear.mutateAsync() })}>
              <Eraser /> Clear
            </Button>
          )
        }
      />
      <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-5 pb-4 sm:px-6" aria-live="polite">
        {q.isPending ? (
          <Skeleton className="h-24" />
        ) : q.isError ? (
          <ErrorState compact error={q.error} onRetry={q.refetch} />
        ) : messages.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-muted-foreground text-sm">Try one of these:</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {['What are the main ideas of this document?', 'List the key definitions with explanations', 'What would be good exam questions from this?'].map((s) => (
                <button key={s} type="button" onClick={() => submit(s)} className="hover:border-primary/50 cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn('flex gap-3', m.role === 'USER' && 'flex-row-reverse')}>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', m.role === 'USER' ? 'bg-muted text-muted-foreground' : 'from-primary to-violet bg-gradient-to-br text-white')}>
                {m.role === 'USER' ? <UserRound className="size-4" /> : <Bot className="size-4" />}
              </span>
              <div className={cn('min-w-0', m.role === 'USER' ? 'max-w-[85%]' : 'flex-1')}>
                {m.role === 'USER' ? (
                  <div className="bg-primary text-primary-foreground rounded-2xl rounded-tr-md px-4 py-2.5 text-sm whitespace-pre-wrap">{m.content}</div>
                ) : (
                  <>
                    <div className="bg-card rounded-2xl rounded-tl-md border px-4 py-3">
                      <Markdown>{m.content}</Markdown>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <SourcesPopover sources={m.sources} />
                      <CopyButton text={m.content} />
                    </div>
                  </>
                )}
              </div>
            </div>
          ))
        )}
        {ask.isPending && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm" role="status">
            <Sparkles className="text-primary size-4 animate-pulse" /> Searching the document…
          </p>
        )}
        {error && (
          <Notice tone="danger" icon={AlertTriangle}>
            {error}
          </Notice>
        )}
        <div ref={endRef} />
      </div>
      <form
        className="border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex items-end gap-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Ask a question about this document…"
            aria-label="Question"
            className="max-h-36 min-h-10 resize-none"
          />
          <Button type="submit" size="icon" disabled={text.trim().length < 2 || ask.isPending} aria-label="Ask">
            <Send />
          </Button>
        </div>
      </form>
      <ConfirmDialog {...confirm.props} />
    </Card>
  );
}

export default function DocumentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['documents', Number(id)], queryFn: () => documentsApi.get(id) });
  useCrumbLabel(q.data?.originalName);
  const confirm = useConfirm();
  const remove = useApiMutation(() => documentsApi.remove(id), { success: 'Document deleted', invalidate: ['documents'], onSuccess: () => navigate('/notes') });

  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} title="Could not open this document" />;
  const doc = { ...q.data, notesGenerated: Object.keys(q.data.generatedNotes ?? {}) };

  return (
    <div className="space-y-6">
      <div>
        <Link to="/notes" className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1.5 text-sm">
          <ArrowLeft className="size-4" /> All documents
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="bg-primary/10 text-primary mt-1 flex size-11 shrink-0 items-center justify-center rounded-xl">
              <FileText className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-page-title break-words">{doc.originalName}</h1>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-2 text-sm">
                {doc.subject && <SubjectTag subject={doc.subject} />}
                <span>{formatBytes(doc.sizeBytes)}</span>
                {doc.pageCount && <span>· {doc.pageCount} pages</span>}
                <span>· {doc.charCount?.toLocaleString()} characters</span>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link to={`/quizzes?new=1&documentId=${doc.id}`}>
                <ClipboardCheck /> Quiz from this
              </Link>
            </Button>
            <Button variant="outline" onClick={() => documentsApi.download(doc.id, doc.originalName).catch((err) => toast.error(getErrorMessage(err, 'Download failed')))}>
              <Download /> Download
            </Button>
            <Button variant="ghost" size="icon" aria-label="Delete document" onClick={() => confirm.ask({ title: 'Delete this document?', description: 'Its generated notes and Q&A chat are deleted too. Saved flashcards are kept.', confirmLabel: 'Delete', onConfirm: () => remove.mutateAsync() })}>
              <Trash2 />
            </Button>
          </div>
        </div>
      </div>

      {doc.status !== 'READY' ? (
        <Card>
          <EmptyState icon={AlertTriangle} title="This document couldn’t be read" description={doc.errorMessage || 'No text could be extracted. Try a text-based PDF, DOCX or TXT.'} />
        </Card>
      ) : (
        <Tabs defaultValue="notes">
          <TabsList>
            <TabsTrigger value="notes">
              <Sparkles /> AI notes
            </TabsTrigger>
            <TabsTrigger value="ask">
              <MessageSquareText /> Ask the document
            </TabsTrigger>
            <TabsTrigger value="text">
              <FileText /> Extracted text
            </TabsTrigger>
          </TabsList>
          <TabsContent value="notes">
            <NotesTab doc={doc} />
          </TabsContent>
          <TabsContent value="ask">
            <AskTab doc={doc} />
          </TabsContent>
          <TabsContent value="text">
            <Card>
              <CardHeaderRow icon={RotateCw} title="Extracted text" description={`${doc._count?.chunks ?? 0} indexed passages${doc.textTruncated ? ' · preview shows the first 50,000 characters' : ''}`} actions={<Badge tone="neutral">Read-only</Badge>} />
              <CardContent>
                <pre className="bg-muted/40 scrollbar-thin max-h-[60vh] overflow-auto rounded-xl border p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap">{doc.extractedText}</pre>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}

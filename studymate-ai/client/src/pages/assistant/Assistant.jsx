import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Eraser, History, MessageSquarePlus, MoreVertical, Pencil, RefreshCw, Search, Send, Sparkles, Trash2, UserRound, AlertTriangle, GraduationCap, Code2, Dumbbell, Lightbulb, BookOpenCheck, Layers, Rocket } from 'lucide-react';
import { aiApi, subjectsApi } from '@/services';
import { getErrorMessage, getErrorDetails, getErrorCode } from '@/services/api';
import { useApiMutation, useDebounce, useSubjects } from '@/hooks';
import { useAuth } from '@/context/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from '@/components/ui/menu';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { EmptyState, ListSkeleton, Notice } from '@/components/common/states';
import { Markdown, CopyButton } from '@/components/common/Markdown';
import { useCrumbLabel } from '@/components/layout/crumbs';
import { CHAT_MODES, DIFFICULTIES } from '@/utils/constants';
import { timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const MODE_ICON = { BEGINNER: Lightbulb, INTERMEDIATE: BookOpenCheck, ADVANCED: Rocket, EXAM_PREP: GraduationCap, PRACTICE: Dumbbell, CODING: Code2, REVISION: Layers };
const STARTERS = {
  BEGINNER: ['Explain {topic} like I’m new to it', 'What’s a simple real-life example of {topic}?'],
  INTERMEDIATE: ['Explain {topic} with a worked example', 'What are common mistakes with {topic}?'],
  ADVANCED: ['Give a rigorous explanation of {topic}', 'How does {topic} connect to related concepts?'],
  EXAM_PREP: ['What are the most likely exam questions on {topic}?', 'Give me a one-page revision sheet for {topic}'],
  PRACTICE: ['Give me 3 practice problems on {topic} with hints', 'Quiz me on {topic} one question at a time'],
  CODING: ['Explain {topic} with a code example', 'Help me debug code that uses {topic}'],
  REVISION: ['Quick recap of {topic} in bullet points', 'Ask me 5 recall questions on {topic}'],
};

function ConversationList({ activeId, onSelect, onNew }) {
  const [search, setSearch] = useState('');
  const term = useDebounce(search.trim(), 300);
  const q = useQuery({ queryKey: ['ai', 'conversations', term], queryFn: () => aiApi.conversations({ search: term || undefined, pageSize: 50 }) });
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <Button className="w-full" onClick={onNew}>
          <MessageSquarePlus /> New chat
        </Button>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats" className="h-9 pl-9" aria-label="Search conversations" />
        </div>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-3">
        {q.isPending ? (
          <ListSkeleton count={4} />
        ) : q.isError ? (
          <p className="text-destructive-foreground p-3 text-sm">Could not load chats.</p>
        ) : q.data.data.length === 0 ? (
          <p className="text-muted-foreground p-4 text-center text-sm">{term ? 'No chats match.' : 'No chats yet. Ask your first question!'}</p>
        ) : (
          <ul className="space-y-0.5">
            {q.data.data.map((c) => {
              const Icon = MODE_ICON[c.mode] ?? Bot;
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => onSelect(c.id)} className={cn('flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors', activeId === c.id ? 'bg-sidebar-active' : 'hover:bg-muted')}>
                    <Icon className={cn('mt-0.5 size-4 shrink-0', activeId === c.id ? 'text-primary' : 'text-muted-foreground')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{c.title}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {c.subject?.name ? `${c.subject.name} · ` : ''}
                        {timeAgo(c.updatedAt)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function MessageBubble({ message, isLast, onRegenerate, regenerating }) {
  const isUser = message.role === 'USER';
  return (
    <div className={cn('flex gap-3', isUser && 'flex-row-reverse')}>
      <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full', isUser ? 'bg-muted text-muted-foreground' : 'from-primary to-violet bg-gradient-to-br text-white')}>
        {isUser ? <UserRound className="size-4" /> : <Bot className="size-4" />}
      </span>
      <div className={cn('group min-w-0', isUser ? 'max-w-[85%]' : 'max-w-[min(100%,52rem)] flex-1')}>
        {isUser ? (
          <div className="bg-primary text-primary-foreground rounded-2xl rounded-tr-md px-4 py-2.5 text-sm whitespace-pre-wrap">{message.content}</div>
        ) : (
          <div className="bg-card rounded-2xl rounded-tl-md border px-4 py-3">
            <Markdown>{message.content}</Markdown>
          </div>
        )}
        {!isUser && !message.pending && (
          <div className="mt-1 flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
            <CopyButton text={message.content} />
            {isLast && (
              <button type="button" onClick={onRegenerate} disabled={regenerating} className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs disabled:opacity-50">
                <RefreshCw className={cn('size-3.5', regenerating && 'animate-spin')} /> Regenerate
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Typing() {
  return (
    <div className="flex gap-3" role="status" aria-label="StudyMate AI is typing">
      <span className="from-primary to-violet flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white">
        <Bot className="size-4" />
      </span>
      <div className="bg-card flex items-center gap-1 rounded-2xl rounded-tl-md border px-4 py-3.5">
        {[0, 150, 300].map((d) => (
          <span key={d} className="bg-muted-foreground/60 size-1.5 animate-bounce rounded-full" style={{ animationDelay: `${d}ms` }} />
        ))}
      </div>
    </div>
  );
}

export default function Assistant() {
  const { conversationId } = useParams();
  const id = conversationId ? Number(conversationId) : null;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: subjects = [] } = useSubjects();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [text, setText] = useState('');
  const [settings, setSettings] = useState({ mode: 'INTERMEDIATE', subjectId: null, topicId: null, difficulty: null });
  const [pendingText, setPendingText] = useState(null);
  const [error, setError] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const confirm = useConfirm();
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const conv = useQuery({ queryKey: ['ai', 'conversation', id], queryFn: () => aiApi.conversation(id), enabled: Boolean(id) });
  useCrumbLabel(conv.data?.title);

  // Sync settings from the loaded conversation, or from ?subjectId/&topic links.
  useEffect(() => {
    if (conv.data) setSettings({ mode: conv.data.mode, subjectId: conv.data.subjectId, topicId: conv.data.topicId, difficulty: conv.data.difficulty });
  }, [conv.data]);
  useEffect(() => {
    if (id) return;
    const subjectId = Number(params.get('subjectId')) || null;
    const topicId = Number(params.get('topicId')) || null;
    const topic = params.get('topic');
    if (subjectId || topic) {
      setSettings((s) => ({ ...s, subjectId, topicId }));
      if (topic) setText(`Explain ${topic} step by step, with an example.`);
      setParams({}, { replace: true });
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [id, params, setParams]);

  const subjectDetail = useQuery({ queryKey: ['subjects', settings.subjectId], queryFn: () => subjectsApi.get(settings.subjectId), enabled: Boolean(settings.subjectId) });
  const topicOptions = useMemo(() => (subjectDetail.data?.chapters ?? []).flatMap((c) => c.topics.map((t) => ({ value: String(t.id), label: t.title }))), [subjectDetail.data]);
  const topicName = topicOptions.find((t) => Number(t.value) === settings.topicId)?.label ?? subjects.find((s) => s.id === settings.subjectId)?.name ?? 'a topic I’m studying';

  const messages = useMemo(() => {
    const list = id ? conv.data?.messages ?? [] : [];
    return pendingText ? [...list, { id: 'pending', role: 'USER', content: pendingText, pending: true }] : list;
  }, [id, conv.data, pendingText]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, pendingText]);

  const updateConv = useApiMutation((body) => aiApi.updateConversation(id, body), { invalidate: [['ai', 'conversations']], error: 'Could not save chat settings' });

  const send = useApiMutation((body) => aiApi.chat(body), {
    error: false,
    onSuccess: (data) => {
      setPendingText(null);
      qc.setQueryData(['ai', 'conversation', data.conversation.id], (old) => ({ ...(old ?? data.conversation), ...data.conversation, messages: [...(old?.messages ?? []), data.userMessage, data.reply] }));
      qc.invalidateQueries({ queryKey: ['ai', 'conversations'] });
      if (!id) navigate(`/assistant/${data.conversation.id}`, { replace: true });
    },
    onError: (err, vars) => {
      setPendingText(null);
      const details = getErrorDetails(err);
      setError({ message: getErrorMessage(err), code: getErrorCode(err), canRetry: Boolean(details?.userMessageId) });
      if (details?.conversationId) {
        qc.invalidateQueries({ queryKey: ['ai', 'conversation', details.conversationId] });
        qc.invalidateQueries({ queryKey: ['ai', 'conversations'] });
        if (!id) navigate(`/assistant/${details.conversationId}`, { replace: true });
      } else {
        setText(vars.message); // nothing was saved; give the text back
      }
    },
  });

  const regenerate = useApiMutation(() => aiApi.regenerate(id), {
    error: false,
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ['ai', 'conversation', id] });
    },
    onError: (err) => setError({ message: getErrorMessage(err), code: getErrorCode(err), canRetry: true }),
  });

  const submit = (value = text) => {
    const message = value.trim();
    if (!message || send.isPending) return;
    setError(null);
    setPendingText(message);
    setText('');
    send.mutate({ conversationId: id ?? undefined, message, ...settings });
  };

  const changeSetting = (key, value) => {
    const next = { ...settings, [key]: value, ...(key === 'subjectId' ? { topicId: null } : {}) };
    setSettings(next);
    if (id) updateConv.mutate(key === 'subjectId' ? { subjectId: value, topicId: null } : { [key]: value });
  };

  const removeConv = useApiMutation(() => aiApi.deleteConversation(id), { success: 'Chat deleted', invalidate: [['ai', 'conversations']], onSuccess: () => navigate('/assistant') });
  const clearConv = useApiMutation(() => aiApi.clearConversation(id), { success: 'Chat cleared', onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'conversation', id] }) });
  const renameConv = useApiMutation((title) => aiApi.updateConversation(id, { title }), {
    success: 'Chat renamed',
    invalidate: [['ai', 'conversations']],
    onSuccess: () => {
      setRenaming(null);
      qc.invalidateQueries({ queryKey: ['ai', 'conversation', id] });
    },
  });

  const mode = CHAT_MODES.find((m) => m.value === settings.mode) ?? CHAT_MODES[1];
  const lastAssistantIndex = messages.map((m) => m.role).lastIndexOf('ASSISTANT');
  const lastIsUser = messages.length > 0 && messages[messages.length - 1].role === 'USER' && !pendingText;
  const list = (
    <ConversationList
      activeId={id}
      onSelect={(cid) => {
        setHistoryOpen(false);
        setError(null);
        navigate(`/assistant/${cid}`);
      }}
      onNew={() => {
        setHistoryOpen(false);
        setError(null);
        setText('');
        navigate('/assistant');
      }}
    />
  );

  return (
    <div className="-mt-2 flex h-[calc(100dvh-8.5rem)] min-h-[520px] gap-4 lg:h-[calc(100dvh-7rem)]">
      <Card className="hidden w-72 shrink-0 overflow-hidden lg:block">{list}</Card>
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" title="Chats">
          {list}
        </SheetContent>
      </Sheet>

      <Card className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setHistoryOpen(true)} aria-label="Show chats">
            <History />
          </Button>
          <div className="w-48">
            <Select value={settings.mode} onValueChange={(v) => changeSetting('mode', v)} options={CHAT_MODES} aria-label="Tutor mode" className="h-9" />
          </div>
          <div className="w-44">
            <Select allowNone noneLabel="Any subject" value={settings.subjectId ? String(settings.subjectId) : null} onValueChange={(v) => changeSetting('subjectId', v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Subject" className="h-9" />
          </div>
          {settings.subjectId && topicOptions.length > 0 && (
            <div className="w-48">
              <Select allowNone noneLabel="Any topic" value={settings.topicId ? String(settings.topicId) : null} onValueChange={(v) => changeSetting('topicId', v ? Number(v) : null)} options={topicOptions} aria-label="Topic" className="h-9" />
            </div>
          )}
          <div className="w-36">
            <Select allowNone noneLabel="Any level" value={settings.difficulty} onValueChange={(v) => changeSetting('difficulty', v)} options={DIFFICULTIES} aria-label="Difficulty" className="h-9" />
          </div>
          {id && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Chat actions">
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setRenaming(conv.data?.title ?? '')}>
                  <Pencil /> Rename
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => confirm.ask({ title: 'Clear this chat?', description: 'All messages are removed but the chat and its settings stay.', confirmLabel: 'Clear messages', onConfirm: () => clearConv.mutateAsync() })}>
                  <Eraser /> Clear messages
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => confirm.ask({ title: 'Delete this chat?', description: 'The conversation is permanently deleted.', confirmLabel: 'Delete chat', onConfirm: () => removeConv.mutateAsync() })}>
                  <Trash2 /> Delete chat
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        <div ref={scrollRef} className="scrollbar-thin flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
          {id && conv.isPending ? (
            <ListSkeleton count={3} />
          ) : id && conv.isError ? (
            <EmptyState icon={AlertTriangle} title="Chat not found" description={getErrorMessage(conv.error)} action={<Button onClick={() => navigate('/assistant')}>Start a new chat</Button>} />
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center">
              <span className="from-primary to-violet flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md">
                <Sparkles className="size-6" />
              </span>
              <h2 className="font-display mt-4 text-xl font-semibold">Hi {user?.fullName?.split(' ')[0]}, what are we learning today?</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                <span className="font-medium">{mode.label} mode</span> — {mode.description.toLowerCase()}.
              </p>
              <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {(STARTERS[settings.mode] ?? STARTERS.INTERMEDIATE).map((s) => {
                  const prompt = s.replace('{topic}', topicName);
                  return (
                    <button key={s} type="button" onClick={() => submit(prompt)} className="hover:border-primary/50 hover:bg-primary/[0.03] cursor-pointer rounded-xl border p-3 text-left text-sm transition-colors">
                      {prompt}
                    </button>
                  );
                })}
              </div>
              <p className="text-caption mt-6">AI can make mistakes. Check important facts against your textbook or teacher.</p>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-6">
              {messages.map((m, i) => (
                <MessageBubble key={m.id} message={m} isLast={i === lastAssistantIndex && i === messages.length - 1} onRegenerate={() => regenerate.mutate()} regenerating={regenerate.isPending} />
              ))}
              {(send.isPending || regenerate.isPending) && <Typing />}
              {error && (
                <Notice
                  tone="danger"
                  icon={AlertTriangle}
                  title={error.code === 'AI_NOT_CONFIGURED' ? 'AI is not configured' : error.code === 'AI_RATE_LIMITED' ? 'AI is busy' : 'The tutor couldn’t reply'}
                  action={
                    error.canRetry && id ? (
                      <Button size="sm" variant="outline" onClick={() => regenerate.mutate()} loading={regenerate.isPending}>
                        <RefreshCw /> Retry
                      </Button>
                    ) : null
                  }
                >
                  {error.message}
                </Notice>
              )}
              {lastIsUser && !error && !send.isPending && !regenerate.isPending && (
                <div className="flex justify-center">
                  <Button size="sm" variant="outline" onClick={() => regenerate.mutate()}>
                    <RefreshCw /> Get a reply
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <form
          className="border-t p-3 sm:p-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="bg-background focus-within:border-ring focus-within:ring-ring/30 mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border p-2 focus-within:ring-[3px]">
            <Textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={1}
              maxLength={6000}
              placeholder={`Ask anything${settings.subjectId ? ` about ${subjects.find((s) => s.id === settings.subjectId)?.name ?? 'this subject'}` : ''}…`}
              aria-label="Message"
              className="max-h-48 min-h-10 resize-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0"
              style={{ height: Math.min(192, 40 + Math.max(0, text.split('\n').length - 1) * 22) }}
            />
            <Tooltip content="Send (Enter)">
              <Button type="submit" size="icon" variant="gradient" disabled={!text.trim() || send.isPending} aria-label="Send message">
                <Send />
              </Button>
            </Tooltip>
          </div>
          <p className="text-muted-foreground mx-auto mt-1.5 flex max-w-4xl justify-between px-1 text-[11px]">
            <span>Enter to send · Shift+Enter for a new line</span>
            {text.length > 5000 && <span className="tabular">{text.length}/6000</span>}
          </p>
        </form>
      </Card>

      <Dialog open={renaming !== null} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
          </DialogHeader>
          <Input value={renaming ?? ''} onChange={(e) => setRenaming(e.target.value)} maxLength={191} aria-label="Chat title" autoFocus />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button disabled={!renaming?.trim()} loading={renameConv.isPending} onClick={() => renameConv.mutate(renaming.trim())}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}

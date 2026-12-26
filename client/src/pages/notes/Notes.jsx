import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Download, FileText, FileType2, Loader2, MoreVertical, Trash2, UploadCloud, FileUp, ShieldCheck } from 'lucide-react';
import { documentsApi } from '@/services';
import { getErrorMessage } from '@/services/api';
import { useApiMutation, useSubjects } from '@/hooks';
import { Card, CardContent, CardHeaderRow } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress, Select } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/menu';
import { PageHeader, EmptyState, ErrorState, GridSkeleton, Notice } from '@/components/common/states';
import { SubjectTag } from '@/components/common/display';
import { ConfirmDialog, useConfirm } from '@/components/common/ConfirmDialog';
import { NOTE_TYPES, labelOf } from '@/utils/constants';
import { formatBytes, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';

const EXT_TONE = { pdf: 'danger', docx: 'info', txt: 'neutral' };
const extOf = (name) => name.split('.').pop().toLowerCase();

function Uploader({ defaultSubjectId }) {
  const ref = useRef(null);
  const qc = useQueryClient();
  const { data: subjects = [] } = useSubjects();
  const [subjectId, setSubjectId] = useState(defaultSubjectId ?? null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const upload = async (file) => {
    setError('');
    setResult(null);
    if (!file) return;
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) return setError('Upload a PDF, DOCX or TXT file.');
    if (file.size > 10 * 1024 * 1024) return setError('Files can be at most 10 MB.');
    setProgress(0);
    try {
      const { data, message } = await documentsApi.upload(file, subjectId, (e) => e.total && setProgress(Math.round((e.loaded / e.total) * 100)));
      await qc.invalidateQueries({ queryKey: ['documents'] });
      if (data.status === 'FAILED') {
        setError(message || data.errorMessage || 'We could not read text from this file.');
      } else {
        setResult(data);
        toast.success('Document processed — ready for notes and Q&A');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Upload failed'));
    } finally {
      setProgress(null);
      if (ref.current) ref.current.value = '';
    }
  };

  const busy = progress !== null;
  return (
    <Card>
      <CardHeaderRow icon={UploadCloud} title="Upload study material" description="Lecture notes, textbook chapters or handouts — PDF, DOCX or TXT up to 10 MB." />
      <CardContent className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            if (!busy) upload(e.dataTransfer.files?.[0]);
          }}
          className={cn('flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center transition-colors sm:flex-row sm:text-left', drag ? 'border-primary bg-primary/5' : 'border-border')}
        >
          <span className="bg-accent text-accent-foreground flex size-12 shrink-0 items-center justify-center rounded-2xl">{busy ? <Loader2 className="size-6 animate-spin" /> : <FileUp className="size-6" />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{busy ? (progress < 100 ? `Uploading… ${progress}%` : 'Extracting text and indexing…') : 'Drag a file here, or choose one'}</p>
            {busy ? <Progress value={progress} className="mt-2 h-1.5" label="Upload progress" /> : <p className="text-muted-foreground text-sm">Scanned images aren’t supported yet — the file needs selectable text.</p>}
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <div className="sm:w-48">
              <Select allowNone noneLabel="No subject" value={subjectId ? String(subjectId) : null} onValueChange={(v) => setSubjectId(v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Link to subject" disabled={busy} />
            </div>
            <input ref={ref} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            <Button onClick={() => ref.current?.click()} disabled={busy}>
              <UploadCloud /> Choose file
            </Button>
          </div>
        </div>
        {error && (
          <Notice tone="danger" icon={AlertCircle}>
            {error}
          </Notice>
        )}
        {result && (
          <Notice
            tone="success"
            icon={CheckCircle2}
            title={`${result.originalName} is ready`}
            action={
              <Button size="sm" asChild>
                <Link to={`/notes/${result.id}`}>Generate notes</Link>
              </Button>
            }
          >
            {result.pageCount ? `${result.pageCount} pages · ` : ''}
            {result.charCount?.toLocaleString()} characters extracted
          </Notice>
        )}
        <p className="text-caption flex items-center gap-1.5">
          <ShieldCheck className="size-3.5" /> Files are private to your account. AI only sees the extracted text you choose to summarise or ask about.
        </p>
      </CardContent>
    </Card>
  );
}

export default function Notes() {
  const [params] = useSearchParams();
  const initialSubject = Number(params.get('subjectId')) || null;
  const [filter, setFilter] = useState(initialSubject);
  const { data: subjects = [] } = useSubjects();
  const q = useQuery({ queryKey: ['documents', 'list', filter], queryFn: () => documentsApi.list(filter ? { subjectId: filter } : {}) });
  const confirm = useConfirm();
  const remove = useApiMutation((id) => documentsApi.remove(id), { success: 'Document deleted', invalidate: ['documents'] });

  return (
    <div className="space-y-6">
      <PageHeader icon={FileText} title="Notes Generator" description="Turn your study material into summaries, exam notes and flashcards — and ask questions answered from the document itself." />
      <Uploader defaultSubjectId={initialSubject} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section-title">Your documents</h2>
        <div className="w-52">
          <Select allowNone noneLabel="All subjects" value={filter ? String(filter) : null} onValueChange={(v) => setFilter(v ? Number(v) : null)} options={subjects.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))} aria-label="Filter by subject" />
        </div>
      </div>

      {q.isPending ? (
        <GridSkeleton count={3} itemClassName="h-40" />
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={q.refetch} />
        </Card>
      ) : q.data.length === 0 ? (
        <Card>
          <EmptyState icon={FileType2} title={filter ? 'No documents for this subject' : 'No documents yet'} description="Upload a PDF, Word document or text file above to get started." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.map((d) => {
            const ext = extOf(d.originalName);
            const ready = d.status === 'READY';
            return (
              <Card key={d.id} interactive={ready} className="relative flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', ready ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive-foreground')}>
                    <FileText className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    {ready ? (
                      <Link to={`/notes/${d.id}`} className="hover:text-primary line-clamp-2 font-semibold break-words after:absolute after:inset-0">
                        {d.originalName}
                      </Link>
                    ) : (
                      <p className="line-clamp-2 font-semibold break-words">{d.originalName}</p>
                    )}
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {formatBytes(d.sizeBytes)}
                      {d.pageCount ? ` · ${d.pageCount} pages` : ''} · {timeAgo(d.createdAt)}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Actions for ${d.originalName}`}>
                        <MoreVertical />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => documentsApi.download(d.id, d.originalName).catch((err) => toast.error(getErrorMessage(err, 'Download failed')))}>
                        <Download /> Download original
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        destructive
                        onSelect={() => confirm.ask({ title: 'Delete this document?', description: `“${d.originalName}”, its generated notes and its Q&A chat are deleted. Flashcards you saved are kept.`, confirmLabel: 'Delete document', onConfirm: () => remove.mutateAsync(d.id) })}
                      >
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <Badge tone={EXT_TONE[ext] ?? 'neutral'} className="uppercase">
                    {ext}
                  </Badge>
                  {ready ? (
                    <Badge tone="success">
                      <CheckCircle2 /> Ready
                    </Badge>
                  ) : (
                    <Badge tone="danger">
                      <AlertCircle /> {d.status === 'FAILED' ? 'Unreadable' : 'Processing'}
                    </Badge>
                  )}
                  {d.subject && <SubjectTag subject={d.subject} className="ml-1 text-xs" />}
                </div>
                {d.status === 'FAILED' && d.errorMessage && <p className="text-muted-foreground mt-2 text-xs">{d.errorMessage}</p>}
                {d.notesGenerated?.length > 0 && <p className="text-muted-foreground mt-3 line-clamp-2 text-xs">Notes: {d.notesGenerated.map((t) => labelOf(NOTE_TYPES, t)).join(', ')}</p>}
              </Card>
            );
          })}
        </div>
      )}
      <ConfirmDialog {...confirm.props} />
    </div>
  );
}

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { toast } from 'sonner';
import { MAX_ADMIN_QUEUE } from '@doughboys-app/shared';
import { adminEarlyQueryOptions, episodesQueryOptions, useQueueEarly } from '@/api/queries';
import { useFan } from '@/auth/fan';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { BacklogSummary } from '@/features/admin/BacklogSummary';
import { Meter } from '@/features/admin/Meter';
import {
  canQueue,
  hours,
  pipelineRows,
  STAGES,
  type PipelineRow,
  type Stage,
} from '@/features/admin/pipeline';
import { formatDate } from '@/lib/format';
import { matches } from '@/lib/search';

/** How many rows to show before asking for a search or filter. */
const SHOWN = 200;

export const Route = createFileRoute('/admin')({ component: AdminGate });

/** Not a page for everyone: to anyone else it doesn't exist (and the API says 403). */
function AdminGate() {
  const fan = useFan();
  if (fan.status === 'loading') return <Skeleton className="h-40 w-full" />;
  if (fan.status !== 'signedIn' || !fan.isAdmin) {
    return <p className="text-muted-foreground py-16 text-center">That page doesn't exist.</p>;
  }
  return <AdminPage />;
}

const day = (iso?: string) => formatDate(iso?.slice(0, 10));

/** What's worth knowing about an episode at its stage. */
function detail({ stage, record }: PipelineRow) {
  if (!record) return undefined;
  switch (stage) {
    case 'done':
      return [
        `Read ${day(record.readAt) ?? ''}`.trim(),
        record.scores ? `${record.scores} scores` : 'no scores found',
        record.readVia === 'import' && 'outside the API',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'failed':
      return [
        record.error ?? `Stopped after ${record.attempts} attempts`,
        record.status === 'transcribe_failed' &&
          ((record.rounds ?? 1) < 2
            ? 'tries one more round on its own'
            : 'gave up after two rounds'),
      ]
        .filter(Boolean)
        .join(' · ');
    case 'transcribing':
      return `Attempt ${record.attempts}, started ${day(record.startedAt)}`;
    case 'transcribed':
      return record.exportedAt
        ? `In the transcripts repo since ${day(record.exportedAt)}, waiting to be read`
        : 'Transcript kept; goes to the transcripts repo at the next export (every 2 hours)';
    case 'reading':
      return 'With Claude now';
    case 'queued':
      return [
        `Queued ${day(record.startedAt)}`,
        record.backlog && 'back catalogue',
        record.error && `last try: ${record.error}`,
      ]
        .filter(Boolean)
        .join(' · ');
    default:
      return undefined;
  }
}

function StageBadge({ stage }: { stage: Stage }) {
  const label = STAGES.find((s) => s.stage === stage)!.label;
  const variant =
    stage === 'done'
      ? 'default'
      : stage === 'failed'
        ? 'destructive'
        : stage === 'not-started'
          ? 'outline'
          : 'secondary';
  return <Badge variant={variant}>{label}</Badge>;
}

function AdminPage() {
  const { api } = Route.useRouteContext();
  const episodes = useQuery(episodesQueryOptions(api));
  const { data, error, isPending, refetch, isFetching } = useQuery(adminEarlyQueryOptions(api));
  const queue = useQueueEarly();
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  /** Sent to the starter, which hasn't recorded them yet. */
  const [justQueued, setJustQueued] = useState<string[]>([]);

  const rows = data && episodes.data ? pipelineRows(episodes.data, data.records) : [];
  const counts = new Map<Stage, number>();
  for (const row of rows) counts.set(row.stage, (counts.get(row.stage) ?? 0) + 1);
  const shown = rows.filter(
    (row) =>
      (stage === 'all' || row.stage === stage) &&
      matches(query, row.episode.title, row.episode.number, row.episode.restaurant),
  );

  const toggle = (number: string, on: boolean) =>
    setSelected((current) =>
      on
        ? [...current, number].slice(0, MAX_ADMIN_QUEUE)
        : current.filter((value) => value !== number),
    );

  const send = () =>
    queue.mutate(selected, {
      onSuccess: ({ queued, skipped }) => {
        setJustQueued((current) => [...current, ...queued]);
        setSelected([]);
        toast.success(
          `Queued ${queued.length} ${queued.length === 1 ? 'episode' : 'episodes'}` +
            (skipped.length ? `; skipped ${skipped.length} (${skipped[0]!.reason})` : ''),
          { description: 'The first one starts now if there’s room.' },
        );
      },
      onError: (err) => toast.error(err.message),
    });

  const loadError = error ?? episodes.error;

  return (
    <section className="space-y-6 pb-20">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Admin</h1>
        <p className="text-muted-foreground text-sm">
          Early scores: which episodes’ audio has been transcribed and read, and what’s next.
        </p>
      </div>

      {loadError && (
        <p role="alert" className="bg-card rounded-xl border p-4 text-sm">
          Couldn’t load the pipeline: {loadError.message}{' '}
          <Button variant="link" className="h-auto p-0" onClick={() => void refetch()}>
            Try again
          </Button>
        </p>
      )}
      {(isPending || episodes.isPending) && !loadError && <Skeleton className="h-40 w-full" />}

      {data && episodes.data && (
        <>
          <section
            aria-label="This month’s audio"
            className="bg-card space-y-2 rounded-xl border p-4"
          >
            <p className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">This month’s audio</span>
              <span className="text-sm tabular-nums">
                {hours(data.usedMinutes)} of {hours(data.capMinutes)} hours
              </span>
            </p>
            <Meter value={data.usedMinutes} max={data.capMinutes} label="Audio used this month" />
            <p className="text-muted-foreground text-xs">
              The back catalogue stops at {hours(data.backlogCapMinutes)} hours, keeping the rest
              for new episodes. Episodes you queue here go ahead of the back catalogue, may use the
              whole cap and are read through Claude’s API, except failed back-catalogue ones, which
              stay back catalogue. It resets on the 1st (UTC).
            </p>
          </section>

          <BacklogSummary
            rows={rows}
            maxRunning={data.maxRunning}
            backlog={data.backlog}
            readBacklog={data.readBacklog}
            usedMinutes={data.usedMinutes}
            backlogCapMinutes={data.backlogCapMinutes}
            transcriptsRepo={data.transcriptsRepo}
          />

          <div className="space-y-3">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              aria-label="Show episodes that are"
              value={stage}
              onValueChange={(value) => setStage((value || 'all') as Stage | 'all')}
              className="flex-wrap justify-start"
            >
              <ToggleGroupItem value="all">All {rows.length}</ToggleGroupItem>
              {STAGES.map(({ stage: value, label }) => (
                <ToggleGroupItem key={value} value={value}>
                  {label} {counts.get(value) ?? 0}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="relative">
              <SearchIcon
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              />
              <Input
                type="search"
                aria-label="Search episodes"
                placeholder="Search by title, number or restaurant"
                className="pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>

          <ul aria-label="Episodes" className="divide-y rounded-xl border">
            {shown.slice(0, SHOWN).map((row) => {
              const { episode } = row;
              const number = episode.number!;
              const pending = justQueued.includes(number) && canQueue(row.stage);
              const selectable = canQueue(row.stage) && !pending;
              const info = pending ? 'Sent to the queue' : detail(row);
              return (
                <li key={episode.slug} className="flex items-start gap-3 px-3 py-2.5">
                  <input
                    type="checkbox"
                    className="accent-primary mt-1 size-4"
                    aria-label={`Select ${episode.title}`}
                    disabled={!selectable}
                    checked={selected.includes(number)}
                    onChange={(event) => toggle(number, event.target.checked)}
                  />
                  <div className="min-w-0 flex-1">
                    <Link
                      to="/episodes/$slug"
                      params={{ slug: episode.slug }}
                      className="block truncate font-medium hover:underline"
                    >
                      {episode.title}
                    </Link>
                    <p className="text-muted-foreground truncate text-xs">
                      {[`#${number}`, formatDate(episode.releaseDate), info]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <StageBadge stage={pending ? 'queued' : row.stage} />
                </li>
              );
            })}
          </ul>
          {shown.length > SHOWN && (
            <p className="text-muted-foreground text-center text-sm">
              Showing {SHOWN} of {shown.length}. Search or filter to see the rest.
            </p>
          )}
          {shown.length === 0 && (
            <p className="text-muted-foreground py-6 text-center">No episodes match.</p>
          )}
          <div className="flex justify-center">
            <Button variant="ghost" size="sm" disabled={isFetching} onClick={() => void refetch()}>
              {isFetching ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>
        </>
      )}

      {selected.length > 0 && (
        <div className="bg-background/95 fixed inset-x-0 bottom-0 z-10 border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-2">
            <p className="flex-1 text-sm">
              {selected.length} selected
              {selected.length === MAX_ADMIN_QUEUE && ` (${MAX_ADMIN_QUEUE} at most)`}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
              Clear
            </Button>
            <Button size="sm" disabled={queue.isPending} onClick={send}>
              {queue.isPending ? 'Queueing…' : 'Queue'}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

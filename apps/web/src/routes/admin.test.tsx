import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { AdminEarly } from '@doughboys-app/shared';
import { seedEpisodes } from '@/test/fixtures';
import { server } from '@/test/server';
import { renderApp, TEST_TOKEN } from '@/test/renderApp';

const early: AdminEarly = {
  month: '2026-12',
  usedMinutes: 90,
  capMinutes: 52 * 60,
  backlogCapMinutes: 40 * 60,
  maxRunning: 3,
  backlog: true,
  readBacklog: false,
  transcriptsRepo: 'owner/transcripts',
  records: [
    {
      slug: 'Chipotle 4 with Raina Huang',
      status: 'transcribed',
      backlog: true,
      attempts: 1,
      startedAt: '2026-12-11T20:57:00Z',
      audioMinutes: 80,
      exportedAt: '2026-12-11T22:47:00Z',
    },
    {
      slug: 'IHOP with Alison Agosti',
      status: 'done',
      backlog: true,
      attempts: 1,
      startedAt: '2026-12-11T20:57:00Z',
      audioMinutes: 60,
      readAt: '2026-12-12T01:00:00Z',
      scores: 3,
      readVia: 'import',
      readsPr: 1,
    },
  ],
};

function adminApi() {
  const queued: string[][] = [];
  server.use(
    http.get('/api/admin/early', ({ request }) =>
      request.headers.get('authorization') === `Bearer ${TEST_TOKEN}`
        ? HttpResponse.json(early)
        : HttpResponse.json({ error: 'Not signed in' }, { status: 401 }),
    ),
    http.post('/api/admin/early/queue', async ({ request }) => {
      const { numbers } = (await request.json()) as { numbers: string[] };
      queued.push(numbers);
      return HttpResponse.json({ queued: numbers, skipped: [] }, { status: 202 });
    }),
  );
  return queued;
}

describe('admin page (ADR 0027)', () => {
  it('doesn’t exist for fans who aren’t admins', async () => {
    seedEpisodes();
    renderApp('/admin');
    expect(await screen.findByText("That page doesn't exist.")).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('shows the month’s audio, the back catalogue and where each episode stands', async () => {
    seedEpisodes();
    adminApi();
    renderApp('/admin', { isAdmin: true });

    expect(await screen.findByText('1.5 of 52 hours')).toBeInTheDocument();
    const backlog = screen.getByRole('region', { name: 'Back catalogue' });
    expect(within(backlog).getByText('1 of 3 read')).toBeInTheDocument();
    expect(within(backlog).getByText('0 of 3')).toBeInTheDocument(); // transcribing now
    const fact = (label: string) =>
      within(backlog).getByText(label).nextElementSibling?.textContent;
    expect(fact('In the transcripts repo, waiting to be read')).toBe('1');
    expect(fact('Read outside the API')).toBe('1');
    expect(fact('Not started')).toBe('1');

    // Main series only, newest first: the Double isn't something the starter takes.
    const rows = within(screen.getByRole('list', { name: 'Episodes' })).getAllByRole('listitem');
    expect(rows.map((row) => within(row).getByRole('link').textContent)).toEqual([
      'Chipotle 4 with Raina Huang',
      'IHOP with Alison Agosti',
      'Taco Bell with Jack Allison',
    ]);
    expect(rows[0]).toHaveTextContent(/In the transcripts repo since Dec 11, 2026/);
    expect(rows[1]).toHaveTextContent(/3 scores · outside the API/);

    // When Claude reads, inside the back catalogue panel, as on Blank Check's admin page.
    const reading = within(backlog).getByLabelText('Reading here');
    expect(reading).toHaveTextContent(/8:47 AM, 12:47 PM, 4:47 PM, 8:47 PM Chicago time/);
    expect(within(reading).getByRole('link', { name: 'pull request #1' })).toHaveAttribute(
      'href',
      'https://github.com/owner/transcripts/pull/1',
    );
    expect(reading).toHaveTextContent(/Last batch: 1 episode loaded Fri, Dec 11, 7:00 PM/);
  });

  it('queues episodes that haven’t started', async () => {
    seedEpisodes();
    const queued = adminApi();
    renderApp('/admin', { isAdmin: true });

    expect(await screen.findByRole('checkbox', { name: /Select Chipotle/ })).toBeDisabled();
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Select Taco Bell with Jack Allison' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Queue' }));

    expect(await screen.findByText('Queued 1 episode')).toBeInTheDocument();
    expect(queued).toEqual([['1']]);
    expect(screen.getByText(/Sent to the queue/)).toBeInTheDocument();
  });

  it('links to it from the account page for admins only', async () => {
    seedEpisodes();
    renderApp('/me', { isAdmin: true });
    expect(await screen.findByRole('link', { name: 'Admin' })).toBeInTheDocument();
  });
});

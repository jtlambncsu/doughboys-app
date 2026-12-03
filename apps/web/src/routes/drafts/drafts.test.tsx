import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { DraftDetail } from '@doughboys-app/shared';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

const fireworks: DraftDetail = {
  id: 'red-white-and-purple-fireworks-draft',
  episode: {
    slug: 'Red, White, and Purple: Fireworks Draft',
    title: 'Red, White, and Purple: Fireworks Draft',
    series: 'double',
    number: 'DD',
    releaseDate: '2023-07-04',
  },
  topic: 'Fireworks',
  drafters: ['Nick Wiger', 'Mike Mitchell'],
  winner: 'Mike Mitchell',
  format: 'Snake draft',
  summary: 'They drafted fireworks for the Fourth.',
  board: [
    {
      person: 'Nick Wiger',
      picks: [
        { round: 1, item: 'Roman candle' },
        { round: 2, item: 'Sparklers', note: 'traded up' },
      ],
    },
    { person: 'Mike Mitchell', picks: [{ round: 1, item: 'Fountain' }] },
  ],
};

describe('drafts (ADR 0021)', () => {
  it('lists drafts with who took part and who won', async () => {
    db.drafts = [fireworks];
    renderApp('/drafts');
    const card = await screen.findByRole('link', { name: /Fireworks/ });
    expect(card).toHaveTextContent('Nick');
    expect(within(card).getByLabelText('Winner')).toBeInTheDocument();
  });

  it('shows the board with everyone’s picks in round order', async () => {
    db.drafts = [fireworks];
    renderApp('/drafts');
    await userEvent.click(await screen.findByRole('link', { name: /Fireworks/ }));

    expect(await screen.findByRole('heading', { name: 'Fireworks draft', level: 1 })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('WinnerMike Mitchell');
    const nick = screen.getByRole('list', { name: 'Nick Wiger’s picks' });
    expect(nick).toHaveTextContent('1Roman candle2Sparklers · traded up');
    expect(screen.getByRole('link', { name: /Fireworks Draft/ })).toBeInTheDocument();
  });

  it('is linked from its episode, and from the menu', async () => {
    db.drafts = [fireworks];
    db.add({
      slug: fireworks.episode.slug,
      series: 'double',
      draft: { id: fireworks.id, topic: 'Fireworks' },
    });
    renderApp(`/episodes/${encodeURIComponent(fireworks.episode.slug)}`);
    await userEvent.click(await screen.findByRole('link', { name: /Fireworks draft/ }));
    expect(await screen.findByRole('heading', { name: 'Fireworks draft', level: 1 })).toBeVisible();
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Drafts',
      }),
    ).toBeInTheDocument();
  });

  it('says so when there are none yet', async () => {
    renderApp('/drafts');
    expect(await screen.findByText(/No drafts yet/)).toBeInTheDocument();
  });
});

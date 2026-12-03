import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/test/server';
import { seedEpisodes } from '@/test/fixtures';
import { renderApp } from '@/test/renderApp';

/** Five chains: four restaurants (one visited three times) and a frozen pizza. */
function seedBoard() {
  const add = (restaurant: string, forks: number, n = 1) => {
    for (let i = 0; i < n; i++) {
      db.add({
        slug: `${restaurant} ${i}`,
        restaurant,
        averageForks: forks,
        releaseDate: `202${i}-01-01`,
      });
    }
  };
  add('Zankou Chicken', 5.67);
  add('Taco Bell', 4, 3);
  add('Tombstone Pizza', 4.5);
  add('IHOP', 3.83);
  add('Arby’s', 2);
  db.chains.set('Tombstone Pizza', {
    name: 'Tombstone Pizza',
    category: 'packaged_food',
    domain: 'tombstonepizza.com',
  });
  db.chains.set('Taco Bell', { name: 'Taco Bell', category: 'restaurant', domain: 'tacobell.com' });
}

const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('link').querySelector('.font-medium')?.textContent);

describe('leaderboard', () => {
  it('puts the top three restaurants on a podium, leaving out non-restaurants', async () => {
    seedBoard();
    renderApp('/');

    const podium = await screen.findByRole('list', { name: 'Top three' });
    expect(names(podium)).toEqual(['Zankou Chicken', 'Taco Bell', 'IHOP']);
    expect(within(podium).getByLabelText('Rank 1')).toHaveTextContent('🥇');
    expect(names(screen.getByRole('list', { name: 'Chains' }))).toEqual(['Arby’s']);
    expect(screen.queryByText('Tombstone Pizza')).not.toBeInTheDocument();
  });

  it('shows how many times each chain was visited, and can sort by it', async () => {
    seedBoard();
    const { router } = renderApp('/');

    const podium = await screen.findByRole('list', { name: 'Top three' });
    expect(within(podium).getByText('3 visits')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Most visited' }));
    expect(names(screen.getByRole('list', { name: 'Top three' }))[0]).toBe('Taco Bell');
    expect(router.state.location.search).toEqual({ sort: 'visits' });
  });

  it('can include everything', async () => {
    seedBoard();
    const { router } = renderApp('/');

    await userEvent.click(await screen.findByRole('radio', { name: 'Everything' }));

    expect(names(screen.getByRole('list', { name: 'Top three' }))).toEqual([
      'Zankou Chicken',
      'Tombstone Pizza',
      'Taco Bell',
    ]);
    expect(router.state.location.search).toEqual({ show: 'all' });
  });

  it('searches by name, keeping each chain’s real rank, and puts the search in the URL', async () => {
    seedBoard();
    const { router } = renderApp('/');

    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search chains' }), 'ihop');

    expect(screen.queryByRole('list', { name: 'Top three' })).not.toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: 'Chains' })).getAllByRole('link');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/^3/); // its rank among all restaurants
    expect(rows[0]).toHaveTextContent('IHOP');
    expect(router.state.location.search).toEqual({ q: 'ihop' });
  });

  it('shows initials when there is no logo', async () => {
    seedBoard();
    renderApp('/');
    const podium = await screen.findByRole('list', { name: 'Top three' });
    expect(within(podium).getByText('ZC')).toBeInTheDocument();
  });

  it('opens the chain’s page', async () => {
    seedEpisodes();
    renderApp('/');

    await userEvent.click(await screen.findByRole('link', { name: /IHOP/ }));

    expect(await screen.findByRole('heading', { name: 'IHOP', level: 1 })).toBeInTheDocument();
  });
});

describe('plate clubs (ADR 0020)', () => {
  const visit = (restaurant: string, date: string, forks: number[]) =>
    db.add({
      slug: `${restaurant} ${date}`,
      restaurant,
      releaseDate: date,
      averageForks: forks.reduce((a, b) => a + b, 0) / forks.length,
      ratings: forks.map((f, i) => ({
        person: `P${i}`,
        forks: f,
        unit: 'forks' as const,
        raw: `${f} forks`,
        ordered: [],
      })),
    });

  it('lists current members with every plate earned, and leaves out former members', async () => {
    visit('Popeyes', '2016-01-01', [5, 5]);
    visit('Popeyes', '2020-01-01', [5, 5, 5]);
    visit('Popeyes', '2023-01-01', [4, 4.5]);
    visit('In-N-Out Burger', '2018-01-01', [5, 5]);
    visit('Arby’s', '2015-01-01', [5, 5]);
    visit('Arby’s', '2024-01-01', [2, 3]);
    const { router } = renderApp('/');

    await userEvent.click(await screen.findByRole('radio', { name: 'Plate Club' }));
    expect(router.state.location.search).toEqual({ sort: 'plates' });

    const platinum = screen.getByRole('list', { name: 'Platinum Plate Club' });
    expect(names(platinum)).toEqual(['In-N-Out Burger']);
    const golden = screen.getByRole('list', { name: 'Golden Plate Club' });
    expect(names(golden)).toEqual(['Popeyes']);
    expect(
      within(golden).getByLabelText('Platinum Plate 2 times, Golden Plate 1 time'),
    ).toBeVisible();
    expect(screen.queryByText('Arby’s')).not.toBeInTheDocument();
  });

  it('ranks a track record above one great visit', async () => {
    visit('One Hit', '2020-01-01', [5, 5]);
    for (const [i, f] of [4.5, 4.75, 4.5, 4.75].entries()) {
      visit('Regular', `201${i}-01-01`, [f, f]);
    }
    for (const year of ['2019', '2021']) visit('Meh', `${year}-01-01`, [2, 2]);
    renderApp('/');
    const podium = await screen.findByRole('list', { name: 'Top three' });
    expect(names(podium)).toEqual(['Regular', 'One Hit', 'Meh']);
  });

  it('still opens old links that sorted by rating', async () => {
    seedBoard();
    renderApp('/?sort=rating');
    expect(await screen.findByRole('radio', { name: 'Top chains' })).toBeChecked();
  });
});

describe('latest episode', () => {
  it('shows the newest episode above the leaderboard, with its score in forks', async () => {
    seedBoard();
    db.add({
      slug: 'Arby’s with Someone New',
      title: 'Arby’s with Someone New',
      restaurant: 'Arby’s',
      averageForks: 3.25,
      releaseDate: '2026-11-19',
    });
    renderApp('/');

    const card = await screen.findByRole('link', {
      name: 'Latest episode: Arby’s with Someone New',
    });
    expect(card).toHaveTextContent('Nov 19, 2026');
    expect(card).toHaveTextContent('3.25');
    await userEvent.click(card);
    expect(
      await screen.findByRole('heading', { name: 'Arby’s with Someone New', level: 1 }),
    ).toBeInTheDocument();
  });

  it('hides while searching', async () => {
    seedBoard();
    renderApp('/?q=taco');
    await screen.findByRole('list', { name: 'Chains' });
    expect(screen.queryByRole('link', { name: /^Latest episode/ })).not.toBeInTheDocument();
  });
});

describe('branding', () => {
  it('says it is an unofficial fan app next to the name, and credits the wiki', async () => {
    seedEpisodes();
    renderApp('/');

    expect(
      await screen.findByRole('link', { name: /Doughboys App\s*Unofficial fan app/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/not affiliated with Doughboys/)).toBeInTheDocument();
  });
});

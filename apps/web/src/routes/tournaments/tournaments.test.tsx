import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { TournamentDetail } from '@doughboys-app/shared';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

const dominos = { name: "Domino's", chain: { slug: 'dominos', domain: null } };

const slice: TournamentDetail = {
  slug: 'the-slice-is-right-2018',
  name: 'The Slice is Right',
  year: 2018,
  emoji: '🍕',
  subject: 'Pizza chains',
  champions: [dominos],
  episodes: 3,
  rounds: [
    {
      episode: {
        slug: 'Juggernaut',
        title: 'The Slice is Right 🍕: Juggernaut Region',
        series: 'main',
        number: '142',
        releaseDate: '2018-03-01',
      },
      stage: 'region',
      name: 'Juggernaut Region',
      match: {
        competitors: [dominos, { name: 'Pizza Hut' }],
        winner: "Domino's",
        summary: "Domino's beat Pizza Hut.",
        championship: false,
      },
    },
    {
      episode: {
        slug: 'FCK',
        title: 'The Slice is Right 🍕: Fat Chance Kitchen Finals',
        series: 'double',
        releaseDate: '2018-03-27',
      },
      stage: 'fat_chance',
      name: 'Fat Chance Kitchen Finals',
    },
    {
      episode: {
        slug: 'Finals',
        title: 'The Slice is Right 🍕: Finals',
        series: 'main',
        number: '147',
        releaseDate: '2018-03-29',
      },
      stage: 'final',
      name: 'Finals',
      match: {
        competitors: [{ name: 'Blaze Pizza' }, { name: 'Costco' }, dominos],
        winner: "Domino's",
        summary: "Domino's won the final vote.",
        championship: true,
      },
    },
  ],
};

const reheated: TournamentDetail = {
  slug: 'reheated-rivalry-2026',
  name: 'Reheated Rivalry',
  year: 2026,
  emoji: '🥵',
  champions: [],
  episodes: 0,
  rounds: [],
};

describe('tournaments', () => {
  it('lists every tournament with its champion', async () => {
    db.tournaments = [reheated, slice];
    renderApp('/tournaments');

    const list = await screen.findByRole('list', { name: 'Tournaments' });
    const cards = within(list).getAllByRole('link');
    expect(cards[0]).toHaveTextContent('Reheated Rivalry');
    expect(cards[0]).toHaveTextContent('Champion not on the wiki yet');
    expect(cards[1]).toHaveTextContent('The Slice is Right2018 · Pizza chains · 3 episodes');
    expect(cards[1]).toHaveTextContent("Domino's");

    await userEvent.click(cards[1]!);
    expect(
      await screen.findByRole('heading', { name: 'The Slice is Right', level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the champion and each round, with winners marked', async () => {
    db.tournaments = [slice];
    renderApp('/tournaments/the-slice-is-right-2018');

    const champion = await screen.findByRole('status');
    expect(champion).toHaveTextContent('Chompion');
    expect(within(champion).getByRole('link', { name: "Domino's" })).toBeInTheDocument();

    const regions = screen.getByRole('region', { name: 'Regions' });
    const competitors = within(regions).getByRole('list', { name: 'Competitors' });
    const [first, second] = within(competitors).getAllByRole('listitem');
    expect(first).toHaveTextContent("Domino'sWon");
    expect(second).toHaveTextContent('Pizza Hut');
    expect(second).not.toHaveTextContent('Won');
    expect(within(regions).getByRole('link', { name: "Domino's" })).toHaveAttribute(
      'href',
      '/chains/dominos',
    );

    const fck = screen.getByRole('region', { name: 'Fat Chance Kitchen' });
    expect(fck).toHaveTextContent('Double · Mar 27, 2018');
    expect(fck).toHaveTextContent('Results coming soon.');

    expect(screen.getByRole('region', { name: 'Chompionship' })).toHaveTextContent(
      "Domino'sChompion",
    );
  });

  it('shows co-champions and a note', async () => {
    db.tournaments = [
      {
        ...slice,
        champions: [dominos, { name: 'Costco' }],
        championNote: 'Co-champions: the Dave Thomas Cup was shared.',
      },
    ];
    renderApp('/tournaments/the-slice-is-right-2018');
    const banner = await screen.findByRole('status');
    expect(banner).toHaveTextContent('Co-chompions');
    expect(banner).toHaveTextContent('Costco');
    expect(banner).toHaveTextContent('the Dave Thomas Cup was shared');
  });

  it('is linked from the header', async () => {
    db.tournaments = [slice];
    renderApp('/');
    await userEvent.click(
      within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Tournaments',
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Tournaments', level: 1 }),
    ).toBeInTheDocument();
  });
});

describe('chain tournament record', () => {
  it('shows how the chain did, linking to each tournament', async () => {
    db.add({
      slug: "Domino's with Matt Kowalick",
      restaurant: "Domino's",
      releaseDate: '2015-08-01',
    });
    db.chainTournaments.set('dominos', [
      {
        tournament: 'the-slice-is-right-2018',
        name: 'The Slice is Right',
        year: 2018,
        emoji: '🍕',
        result: 'Chompion',
        champion: true,
      },
    ]);
    renderApp('/chains/dominos');

    const section = await screen.findByRole('region', { name: 'Tournaments' });
    expect(within(section).getByRole('link')).toHaveTextContent(
      '🏆The Slice is Right 2018· Chompion',
    );
    expect(within(section).getByRole('link')).toHaveAttribute(
      'href',
      '/tournaments/the-slice-is-right-2018',
    );
  });
});

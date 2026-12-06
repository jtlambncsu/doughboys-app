import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { seedEpisodes } from '@/test/fixtures';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

describe('episode list', () => {
  it('shows the main show, newest first, and switches to the Double', async () => {
    seedEpisodes();
    renderApp('/episodes');

    const list = await screen.findByRole('region', { name: 'Episode list' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((l) => l.getAttribute('aria-label')),
    ).toEqual([
      'Chipotle 4 with Raina Huang',
      'IHOP with Alison Agosti',
      'Taco Bell with Jack Allison',
    ]);

    await userEvent.click(screen.getByRole('tab', { name: 'Double' }));
    expect(
      within(screen.getByRole('region', { name: 'Episode list' })).getByRole('link', {
        name: /Mama Celeste/,
      }),
    ).toBeInTheDocument();
  });

  it('groups by month, leads with the restaurant and shows a themed month once', async () => {
    seedEpisodes();
    db.add({
      slug: 'Drac 1',
      title: 'Drac-Dough-Ber-Fang 🧛: JW Steakhouse with The Sloppy Boys',
      releaseDate: '2030-10-29',
    });
    db.add({
      slug: 'Drac 2',
      title: 'Drac-Dough-Ber-Fang 🧛: STK with Stavros Halkias',
      releaseDate: '2030-10-15',
    });
    renderApp('/episodes');

    const october = await screen.findByRole('region', { name: 'October 2030' });
    expect(within(october).getAllByText('Drac-Dough-Ber-Fang 🧛')).toHaveLength(1);
    const first = within(october).getAllByRole('link')[0]!;
    expect(first).toHaveTextContent('JW Steakhouse');
    expect(first).toHaveTextContent('with The Sloppy Boys');
  });

  it('searches guests', async () => {
    seedEpisodes();
    renderApp('/episodes?series=all');

    await userEvent.type(await screen.findByRole('searchbox'), 'sandy');

    expect(
      within(screen.getByRole('region', { name: 'Episode list' })).getAllByRole('link'),
    ).toHaveLength(1);
  });
});

describe('episode page', () => {
  it("shows each person's rating and order, and links to the wiki", async () => {
    seedEpisodes();
    renderApp(`/episodes/${encodeURIComponent('IHOP with Alison Agosti')}`);

    expect(
      await screen.findByRole('heading', { name: 'IHOP with Alison Agosti' }),
    ).toBeInTheDocument();
    // Each guest links to their page (ADR 0022).
    expect(screen.getByRole('link', { name: 'Alison Agosti' })).toHaveAttribute(
      'href',
      '/guests/alison-agosti',
    );
    expect(screen.getByRole('link', { name: 'Dave Ferguson' })).toBeInTheDocument();
    const ratings = screen.getByRole('region', { name: 'Ratings' });
    expect(within(ratings).getByText('Nick Wiger').closest('[data-slot=card]')).toHaveTextContent(
      'Nick Wiger4 forksCoffeeSplashberry',
    );
    expect(within(ratings).getByText('-')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read more/ })).toHaveAttribute(
      'href',
      'https://doughboys.fandom.com/wiki/IHOP%20with%20Alison%20Agosti',
    );
  });

  it('shows the not-found page for an unknown episode', async () => {
    renderApp('/episodes/nope');
    expect(await screen.findByText("That page doesn't exist.")).toBeInTheDocument();
  });
});

describe('episode to chain', () => {
  it('links the restaurant to its chain page', async () => {
    seedEpisodes();
    renderApp(`/episodes/${encodeURIComponent('IHOP with Alison Agosti')}`);

    await userEvent.click(await screen.findByRole('link', { name: 'IHOP' }));

    expect(await screen.findByRole('heading', { name: 'IHOP', level: 1 })).toBeInTheDocument();
  });
});

describe('episode page extras', () => {
  const ihop = `/episodes/${encodeURIComponent('IHOP with Alison Agosti')}`;

  it('shows the synopsis and the Snack or Wack', async () => {
    seedEpisodes();
    renderApp(ihop);

    expect(await screen.findByText(/welcome guest Alison Agosti/)).toBeInTheDocument();
    expect(screen.getByText('They play Snack or Wack.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Snack or Wack' })).toHaveTextContent('SweeTarts');
  });

  it('shows three quotes, then all of them on request', async () => {
    seedEpisodes();
    renderApp(ihop);

    const quotes = await screen.findByRole('region', { name: 'Quotes' });
    expect(within(quotes).getAllByRole('figure')).toHaveLength(3);
    expect(within(quotes).getByText('“Mitch: Tip twenty percent.”')).toBeInTheDocument();
    expect(within(quotes).getByText('— Mike Mitchell')).toBeInTheDocument();

    await userEvent.click(within(quotes).getByRole('button', { name: 'Show all 4 quotes' }));
    expect(within(quotes).getAllByRole('figure')).toHaveLength(4);
  });

  it('keeps Nick’s intro folded until opened', async () => {
    seedEpisodes();
    renderApp(ihop);

    const trigger = await screen.findByRole('button', { name: 'Nick’s intro' });
    expect(screen.queryByText('The year was 1958.')).not.toBeInTheDocument();
    await userEvent.click(trigger);
    expect(screen.getByText('The year was 1958.')).toBeInTheDocument();
  });

  it('shows roasts and links related episodes', async () => {
    seedEpisodes();
    renderApp(ihop);

    expect(await screen.findByRole('region', { name: 'Roast Spoonman' })).toHaveTextContent(
      'A walking syrup spill',
    );
    await userEvent.click(screen.getByRole('link', { name: 'Taco Bell with Jack Allison' }));
    expect(
      await screen.findByRole('heading', { name: 'Taco Bell with Jack Allison', level: 1 }),
    ).toBeInTheDocument();
  });
});

describe('new episodes from the podcast feed', () => {
  it('are marked new in the list', async () => {
    seedEpisodes();
    renderApp('/episodes');

    const row = await screen.findByRole('link', { name: /Chipotle 4 with Raina Huang/ });
    expect(within(row).getByText('New')).toBeInTheDocument();
  });

  it('explain that ratings are coming, and credit the feed instead of the wiki', async () => {
    seedEpisodes();
    renderApp(`/episodes/${encodeURIComponent('Chipotle 4 with Raina Huang')}`);

    expect(
      await screen.findByText(/Just released\. Ratings, orders and quotes/),
    ).toBeInTheDocument();
    expect(screen.getByText(/before a review of Chipotle/)).toBeInTheDocument();
    expect(screen.getByText('Synopsis from the official podcast feed.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Read more/ })).not.toBeInTheDocument();
  });
});

describe('early scores', () => {
  const tmnt = {
    slug: 'TMNT Pizzeria with Podcast: The Ride',
    title: 'TMNT Pizzeria with Podcast: The Ride',
    number: '570',
    restaurant: 'TMNT Pizza',
    releaseDate: '2030-11-19',
    source: 'feed' as const,
    earlyForks: 3.63,
    early: {
      averageForks: 3.63,
      readAt: '2030-11-19T17:30:00Z',
      ratings: [
        {
          person: 'Nick Wiger',
          forks: 3.25,
          unit: 'forks' as const,
          ordered: ['Pizza'],
          at: '1:42:10',
        },
        { person: 'Mike Mitchell', forks: 4, unit: 'forks' as const, ordered: [] },
      ],
    },
  };

  it('shows them on the episode, labelled as read from the audio', async () => {
    db.add(tmnt);
    renderApp(`/episodes/${encodeURIComponent(tmnt.slug)}`);

    const section = await screen.findByRole('region', { name: 'Early scores' });
    expect(section).toHaveTextContent('Picked out of the episode’s audio automatically');
    expect(section).toHaveTextContent('3.63');
    const scores = within(section).getByRole('group', { name: 'Early scores' });
    expect(within(scores).getByText('Nick Wiger').closest('[data-slot=card]')).toHaveTextContent(
      'Nick Wiger3.25 forksPizzaSaid at 1:42:10',
    );
  });

  it('marks them as early in the list', async () => {
    db.add(tmnt);
    renderApp('/episodes');
    const row = await screen.findByRole('link', { name: tmnt.title });
    expect(row).toHaveTextContent('3.63');
    expect(row).toHaveTextContent('early');
  });

  it('adds people the wiki leaves out, marked as from the audio', async () => {
    db.add({
      slug: "Gino's East with Carmen Christopher",
      averageForks: 3.17,
      ratings: [{ person: 'Nick Wiger', forks: 4, unit: 'forks', raw: '4 forks', ordered: [] }],
      alsoFromAudio: [
        { person: 'Amelia Marino', forks: 3.75, unit: 'forks', ordered: [], at: '1:44:11' },
      ],
    });
    renderApp(`/episodes/${encodeURIComponent("Gino's East with Carmen Christopher")}`);

    const ratings = await screen.findByRole('region', { name: 'Ratings' });
    const amelia = within(ratings).getByText('Amelia Marino').closest('[data-slot=card]');
    expect(amelia).toHaveTextContent('From the audio');
    expect(amelia).toHaveTextContent('3.75 forks');
    expect(
      within(ratings).getByText('Nick Wiger').closest('[data-slot=card]'),
    ).not.toHaveTextContent('From the audio');
    expect(ratings).toHaveTextContent('They don’t change the overall score.');
  });
});

describe('details from the audio (ADR 0019)', () => {
  const insights = {
    items: [
      {
        item: 'Crunchwrap Supreme',
        person: 'Nick Wiger',
        verdict: 'loved' as const,
        note: 'perfect ratio',
      },
      { item: 'Crunchwrap Supreme', person: 'Mike Mitchell', verdict: 'liked' as const, note: '' },
      {
        item: 'Baja Blast',
        person: 'Mike Mitchell',
        verdict: 'disliked' as const,
        note: 'too sweet',
      },
    ],
    snackOrWack: [{ item: 'Takis', person: 'Nick Wiger', verdict: 'wack' as const }],
    scoreChanges: [
      { person: 'Nick Wiger', restaurant: 'Taco Bell', from: 4, to: 4.5, at: '0:12:30' },
    ],
  };

  it('shows what each person thought of the food, Snack or Wack and score changes', async () => {
    db.add({ slug: 'Taco Bell 9 with Guest', restaurant: 'Taco Bell', audioInsights: insights });
    renderApp(`/episodes/${encodeURIComponent('Taco Bell 9 with Guest')}`);

    const section = await screen.findByRole('region', { name: 'What they thought of the food' });
    expect(section).toHaveTextContent('From the audio');
    const verdicts = within(section).getByRole('list', { name: 'Food verdicts' });
    expect(verdicts).toHaveTextContent('Crunchwrap SupremeNick: Loved · perfect ratioMike: Liked');
    expect(verdicts).toHaveTextContent('Baja BlastMike: Disliked · too sweet');
    expect(section).toHaveTextContent('Takis: Nick wack');
    expect(section).toHaveTextContent('Nick changed Taco Bell: 4 → 4.5 forks (at 0:12:30)');
  });

  it('leaves Snack or Wack to the wiki when it has one', async () => {
    db.add({
      slug: 'Taco Bell 9 with Guest',
      restaurant: 'Taco Bell',
      audioInsights: insights,
      details: { snackOrWack: 'Takis: wack.', quotes: [], roasts: [], related: [] },
    });
    renderApp(`/episodes/${encodeURIComponent('Taco Bell 9 with Guest')}`);

    const section = await screen.findByRole('region', { name: 'What they thought of the food' });
    expect(section).not.toHaveTextContent('Takis');
  });
});

describe('awkward titles and plates', () => {
  it('opens episodes with "?" or "/" in the title', async () => {
    db.add({ slug: 'White Sauces Part 1: Is It White?', series: 'double' });
    db.add({ slug: "Carl's Jr./Hardee's 4 with Stavros Halkias", restaurant: "Carl's Jr." });
    renderApp(`/episodes/${encodeURIComponent('White Sauces Part 1: Is It White?')}`);
    expect(
      await screen.findByRole('heading', { name: 'White Sauces Part 1: Is It White?', level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the plate an episode earned', async () => {
    db.add({
      slug: 'Popeyes with Guest',
      restaurant: 'Popeyes',
      averageForks: 5,
      ratings: [5, 5, 5].map((forks, i) => ({
        person: `P${i}`,
        forks,
        unit: 'forks' as const,
        raw: '5 forks',
        ordered: [],
      })),
    });
    renderApp(`/episodes/${encodeURIComponent('Popeyes with Guest')}`);
    expect(await screen.findByText('Platinum Plate')).toBeInTheDocument();
  });
});

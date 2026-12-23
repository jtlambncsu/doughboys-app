import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { chainSlug } from '@doughboys-app/shared';
import { http, HttpResponse } from 'msw';
import { db, server } from '@/test/server';
import { renderApp } from '@/test/renderApp';

function seedTacoBell() {
  db.chains.set('Taco Bell', { name: 'Taco Bell', category: 'restaurant', domain: 'tacobell.com' });
  db.add({
    slug: 'Taco Bell with Jack Allison',
    number: '2',
    restaurant: 'Taco Bell',
    releaseDate: '2015-05-25',
    averageForks: 4.33,
    ratings: [
      { person: 'Nick Wiger', forks: 4.5, unit: 'forks', raw: '4.5 forks', ordered: [] },
      { person: 'Mike Mitchell', forks: 4, unit: 'forks', raw: '4 forks', ordered: [] },
    ],
  });
  db.add({
    slug: 'Taco Bell 2 with Jon Gabrus',
    number: '86',
    restaurant: 'Taco Bell',
    releaseDate: '2017-01-26',
    averageForks: 4.67,
  });
  db.add({
    slug: 'Taco Bell 4 with Gillian Jacobs',
    number: '156',
    restaurant: 'Taco Bell',
    releaseDate: '2018-05-31',
    averageForks: 4,
  });
  db.add({
    slug: 'Munch Madness: Dough Quiero Talk-O-Bell',
    number: '436',
    restaurant: 'Taco Bell',
    releaseDate: '2024-03-07',
  });
}

const chainUrl = (name: string) => `/chains/${chainSlug(name)}`;

describe('chain page', () => {
  it('lists every rated visit, newest first, with the change from the visit before', async () => {
    seedTacoBell();
    renderApp(chainUrl('Taco Bell'));

    expect(await screen.findByRole('heading', { name: 'Taco Bell', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('4 visits · 3 rated')).toBeInTheDocument();

    const visits = within(screen.getByRole('list', { name: 'Rated visits' })).getAllByRole('link');
    expect(
      visits.map((v) => v.querySelector('.font-medium + p, p.font-medium')?.textContent),
    ).toEqual([
      'Taco Bell 4 with Gillian Jacobs',
      'Taco Bell 2 with Jon Gabrus',
      'Taco Bell with Jack Allison',
    ]);
    expect(visits[0]).toHaveTextContent('Visit 3');
    expect(visits[0]).toHaveTextContent('Down 0.67 from last visit');
    expect(visits[1]).toHaveTextContent('Up 0.34 from last visit');
    expect(within(visits[2]!).getByRole('list', { name: 'Scores' })).toHaveTextContent(
      'Nick 4.5Mike 4',
    );
  });

  it("shows a theme month's unit, and no plate for scores out of 10", async () => {
    db.chains.set("Trader Joe's", { name: "Trader Joe's", category: 'grocery', domain: null });
    const carts = (person: string, forks: number) => ({
      person,
      forks,
      unit: 'carts',
      raw: `${forks} carts`,
      ordered: [] as string[],
    });
    db.add({
      slug: "Trader Joe's with John Hodgman and David Rees",
      number: '258',
      restaurant: "Trader Joe's",
      releaseDate: '2020-07-02',
      averageForks: 3.81,
      ratings: [carts('Nick Wiger', 7.5), carts('Mike Mitchell', 7.5), carts('David Rees', 8)],
    });
    renderApp(chainUrl("Trader Joe's"));

    const scores = await screen.findByRole('list', { name: 'Scores' });
    expect(scores).toHaveTextContent('Nick 7.5 cartsMike 7.5 cartsDavid 8 carts');
    expect(screen.queryByText(/Platinum/)).not.toBeInTheDocument();
  });

  it('shows a score chart when there are several rated visits', async () => {
    seedTacoBell();
    renderApp(chainUrl('Taco Bell'));

    expect(await screen.findByText('Score over time')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Scores for 3 rated visits' })).toBeInTheDocument();
  });

  it('lists episodes without a rating separately', async () => {
    seedTacoBell();
    renderApp(chainUrl('Taco Bell'));

    const others = await screen.findByRole('list', { name: 'Other episodes' });
    expect(within(others).getByRole('link')).toHaveTextContent('Munch Madness');
  });

  it('lists limited-time visits on their own, out of the chain score (ADR 0035)', async () => {
    seedTacoBell();
    db.add({
      slug: 'Taco Bell 9 with Someone',
      number: '900',
      restaurant: 'Taco Bell',
      special: 'Avengers menu',
      releaseDate: '2026-12-10',
      averageForks: 1,
    });
    renderApp('/chains/taco-bell');

    const specials = await screen.findByRole('list', { name: 'Special visits' });
    expect(specials).toHaveTextContent('Avengers menu');
    expect(specials).toHaveTextContent('Taco Bell 9 with Someone');
    expect(screen.getByRole('list', { name: 'Rated visits' })).not.toHaveTextContent('Taco Bell 9');
  });

  it('opens an episode from a visit', async () => {
    seedTacoBell();
    renderApp(chainUrl('Taco Bell'));

    await userEvent.click(await screen.findByRole('link', { name: /Taco Bell 2 with Jon Gabrus/ }));

    expect(
      await screen.findByRole('heading', { name: 'Taco Bell 2 with Jon Gabrus' }),
    ).toBeInTheDocument();
  });

  it('handles names that need escaping in the URL', async () => {
    db.add({ slug: 'Which Wich? with X', restaurant: 'Which Wich?', averageForks: 3 });
    renderApp(chainUrl('Which Wich?'));

    expect(
      await screen.findByRole('heading', { name: 'Which Wich?', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Score over time')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The visit' })).toBeInTheDocument();
  });

  it('shows the not-found page for a chain that does not exist', async () => {
    renderApp('/chains/no-such-chain');
    expect(await screen.findByText("That page doesn't exist.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the leaderboard' })).toBeInTheDocument();
  });
});

describe('chain page details from the audio (ADR 0019)', () => {
  it('shows what to order, what to skip and score changes', async () => {
    const slug = chainSlug('Taco Bell');
    server.use(
      http.get('/api/chains/:slug', () =>
        HttpResponse.json({
          slug,
          name: 'Taco Bell',
          visits: 1,
          ratedVisits: 0,
          episodes: [],
          whatToOrder: [
            {
              item: 'Crunchwrap Supreme',
              loved: 2,
              liked: 1,
              mixed: 0,
              disliked: 0,
              notes: ['perfect ratio'],
            },
            { item: 'Baja Blast', loved: 0, liked: 0, mixed: 0, disliked: 2, notes: ['too sweet'] },
          ],
          scoreChanges: [
            {
              person: 'Nick Wiger',
              restaurant: 'Taco Bell',
              from: 4,
              to: 4.5,
              at: '0:12:30',
              episode: {
                slug: 'Taco Bell 2 with Jon Gabrus',
                title: 'Taco Bell 2',
                releaseDate: '2017-01-26',
              },
            },
          ],
        }),
      ),
    );
    renderApp(chainUrl('Taco Bell'));

    const section = await screen.findByRole('region', { name: 'What to order' });
    expect(within(section).getByRole('list', { name: 'Order' })).toHaveTextContent(
      'Crunchwrap Supremeloved 2× · liked 1× · “perfect ratio”',
    );
    expect(within(section).getByRole('list', { name: 'Maybe skip' })).toHaveTextContent(
      'Baja Blastdisliked 2× · “too sweet”',
    );
    const changes = screen.getByRole('region', { name: 'Score changes' });
    expect(changes).toHaveTextContent('Nick Wiger: 4 → 4.5 forks in Taco Bell 2');
    expect(within(changes).getByRole('link', { name: 'Taco Bell 2' })).toBeInTheDocument();
  });
});

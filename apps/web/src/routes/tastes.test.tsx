import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

const r = (person: string, forks: number) => ({
  person,
  forks,
  unit: 'forks',
  raw: `${forks} forks`,
  ordered: [] as string[],
});

function seed() {
  for (const [slug, date] of [
    ['Taco Bell with Jon Gabrus', '2016-01-07'],
    ['Taco Bell 2 with Jon Gabrus', '2019-01-07'],
  ] as const) {
    db.add({
      slug,
      restaurant: 'Taco Bell',
      releaseDate: date,
      averageForks: 4,
      guests: ['Jon Gabrus'],
      ratings: [r('Nick Wiger', 4), r('Mike Mitchell', 4), r('Jon Gabrus', 4)],
      audioInsights: {
        items: [
          {
            item: 'Crunchwrap Supreme',
            person: 'Nick Wiger',
            verdict: 'loved',
            note: 'perfect',
            kind: 'taco_burrito',
          },
          {
            item: 'Chalupa',
            person: 'Nick Wiger',
            verdict: 'disliked',
            note: '',
            kind: 'taco_burrito',
          },
          { item: 'Nacho Fries', person: 'Mike Mitchell', verdict: 'disliked', note: 'soggy' },
          { item: 'Baja Blast', person: 'Jon Gabrus', verdict: 'loved', note: 'the nectar' },
        ],
        snackOrWack: [],
        scoreChanges:
          slug === 'Taco Bell 2 with Jon Gabrus'
            ? [
                {
                  person: 'Mike Mitchell',
                  restaurant: 'Taco Bell',
                  from: 3.5,
                  to: 4,
                  at: '1:02:00',
                },
              ]
            : [],
      },
    });
  }
}

describe('people and their tastes', () => {
  it('shows each host’s taste profile', async () => {
    seed();
    renderApp('/stats');
    await userEvent.click(await screen.findByRole('link', { name: /Nick and Mitch’s tastes/ }));

    const nick = await screen.findByRole('article', { name: 'Nick Wiger' });
    expect(within(nick).getByRole('list', { name: 'By kind of dish' })).toHaveTextContent(
      'Tacos and burritos50% liked · 4',
    );
    expect(within(nick).getByRole('list', { name: 'Loved most' })).toHaveTextContent(
      'Crunchwrap Supreme at Taco Bellloved 2 times · “perfect”',
    );
    const mitch = screen.getByRole('article', { name: 'Mike Mitchell' });
    expect(within(mitch).getByRole('list', { name: 'Disliked most' })).toHaveTextContent(
      'Nacho Fries',
    );
  });

  it('lists score changes and who changes their mind', async () => {
    seed();
    renderApp('/score-changes');

    expect(await screen.findByRole('list', { name: 'Who changes their mind' })).toHaveTextContent(
      'Mike Mitchell1 change · 1 up, 0 down',
    );
    expect(screen.getByRole('list', { name: 'Changes' })).toHaveTextContent(
      /Mike Mitchell on Taco Bell.*3\.5\s*4/,
    );
  });

  it('shows what a guest thought of the food', async () => {
    seed();
    renderApp('/guests/jon-gabrus');

    expect(await screen.findByRole('list', { name: 'Loved' })).toHaveTextContent(
      'Baja Blast at Taco Bellloved · “the nectar”',
    );
    expect(screen.getByText('None heard')).toBeInTheDocument();
  });
});

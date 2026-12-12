import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

const r = (person: string, forks: number, ordered: string[] = []) => ({
  person,
  forks,
  unit: 'forks',
  raw: `${forks} forks`,
  ordered,
});
const bit = (name: string) => ({ name, note: '', at: '1:00' });

function seed() {
  for (const [slug, date, forks] of [
    ['Taco Bell with Jon Gabrus', '2016-01-07', 4.5],
    ['Taco Bell 2 with Jon Gabrus', '2019-01-07', 4],
    ['Taco Bell 3 with Jon Gabrus', '2019-06-07', 3],
  ] as const) {
    db.add({
      slug,
      restaurant: 'Taco Bell',
      releaseDate: date,
      averageForks: forks,
      guests: ['Jon Gabrus'],
      ratings: [r('Nick Wiger', forks, ['Crunchwrap Supreme']), r('Mike Mitchell', forks)],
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
            item: 'Nacho Fries',
            person: 'Mike Mitchell',
            verdict: 'disliked',
            note: 'soggy',
            kind: 'side',
          },
        ],
        snackOrWack: [],
        scoreChanges: [],
        bits: [bit('Spoonman'), bit('Snack or Wack')],
      },
    });
  }
}

describe('menu hall of fame', () => {
  it('lists the most loved and hated dishes, by kind and by orders', async () => {
    seed();
    renderApp('/stats');
    await userEvent.click(await screen.findByRole('link', { name: /Menu hall of fame/ }));

    const loved = await screen.findByRole('list', { name: 'Most loved' });
    expect(loved).toHaveTextContent('Crunchwrap Supreme');
    expect(loved).toHaveTextContent('3 loved');
    expect(screen.getByRole('list', { name: 'Most hated' })).toHaveTextContent('Nacho Fries');
    await userEvent.click(screen.getByRole('button', { name: 'Fries and sides' }));
    expect(screen.getByText(/Most hated/, { selector: 'dt' }).nextSibling).toHaveTextContent(
      'Nacho Fries at Taco Bell',
    );
    expect(screen.getByRole('list', { name: 'Ordered most' })).toHaveTextContent('3 orders');
  });
});

describe('era changes', () => {
  it('shows each year’s scores and the bits heard', async () => {
    seed();
    renderApp('/eras');

    const table = await screen.findByRole('table', { name: 'Year by year' });
    const rows = within(table).getAllByRole('row');
    expect(rows[2]).toHaveTextContent(/2019\s*2\s*3\.50/);
    expect(screen.getByRole('list', { name: 'Bits' })).toHaveTextContent(
      'Spoonman3 episodes · 2016–2019',
    );
    expect(screen.getByRole('list', { name: 'Bits by year' })).toHaveTextContent(
      '2019 (2 read, Snack or Wack in 2): Snack or Wack 2, Spoonman 2',
    );
  });
});

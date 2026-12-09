import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

const r = (person: string, forks: number, unit = 'forks') => ({
  person,
  forks,
  unit,
  raw: `${forks} ${unit}`,
  ordered: [] as string[],
});

function seed() {
  db.add({
    slug: 'Jockdoughberfest 🏈: Hooters with Jon Gabrus',
    restaurant: 'Hooters',
    releaseDate: '2017-10-05',
    averageForks: 3.5,
    ratings: [r('Nick Wiger', 3, 'jugs'), r('Mike Mitchell', 4, 'jugs')],
  });
  db.add({
    slug: 'Taco Bell with Jack Allison',
    restaurant: 'Taco Bell',
    releaseDate: '2015-05-14',
    averageForks: 3.5,
    ratings: [r('Nick Wiger', 5), r('Mike Mitchell', 2)],
  });
}

describe('theme months', () => {
  it('lists themes and opens one with its episodes', async () => {
    seed();
    renderApp('/themes');

    const list = await screen.findByRole('list', { name: 'Themes' });
    const card = within(list).getByRole('link', { name: /Jockdoughberfest/ });
    expect(card).toHaveTextContent('Scored in jugs');

    await userEvent.click(card);
    expect(await screen.findByRole('heading', { name: 'Jockdoughberfest' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Units' })).toHaveTextContent('jugs');
    expect(
      within(screen.getByRole('list', { name: 'Episodes' })).getByRole('link', {
        name: 'Hooters with Jon Gabrus',
      }),
    ).toBeInTheDocument();
  });
});

describe('Nick vs. Mitch', () => {
  it('compares the hosts', async () => {
    seed();
    renderApp('/nick-vs-mitch');

    expect(await screen.findByRole('heading', { name: 'Nick vs. Mitch' })).toBeInTheDocument();
    expect(screen.getByText(/Of the 2 episodes they both scored/)).toBeInTheDocument();
    const nickMore = screen.getByRole('list', { name: 'Nick liked it more' });
    expect(nickMore).toHaveTextContent('Taco Bell');
    expect(nickMore).toHaveTextContent('Nick 5');
    const mitchMore = screen.getByRole('list', { name: 'Mitch liked it more' });
    expect(mitchMore).toHaveTextContent('Mitch 4');
    expect(mitchMore).toHaveTextContent('in jugs');
  });
});

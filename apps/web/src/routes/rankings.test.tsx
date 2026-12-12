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
  db.add({
    slug: 'Taco Bell with Jon Gabrus',
    restaurant: 'Taco Bell',
    releaseDate: '2016-01-07',
    averageForks: 4.5,
    guests: ['Jon Gabrus'],
    ratings: [r('Nick Wiger', 5), r('Mike Mitchell', 4), r('Jon Gabrus', 4.5)],
  });
  db.add({
    slug: 'Taco Bell 2 with Jon Gabrus',
    restaurant: 'Taco Bell',
    releaseDate: '2017-01-26',
    averageForks: 4,
    guests: ['Jon Gabrus'],
    ratings: [r('Nick Wiger', 4.5), r('Mike Mitchell', 3.5), r('Jon Gabrus', 4)],
  });
  db.add({
    slug: 'Olive Garden with Jon Gabrus',
    restaurant: 'Olive Garden',
    releaseDate: '2018-03-01',
    averageForks: 2,
    guests: ['Jon Gabrus'],
    ratings: [r('Nick Wiger', 1.5), r('Mike Mitchell', 2.5), r('Jon Gabrus', 2)],
  });
}

describe('rankings', () => {
  it('opens from the stats page and ranks chains by host and food type', async () => {
    seed();
    renderApp('/stats');

    await userEvent.click(await screen.findByRole('link', { name: /Rankings/ }));
    expect(await screen.findByRole('heading', { name: 'Rankings' })).toBeInTheDocument();

    const nickFavourites = screen.getByRole('list', { name: 'Nick’s favourites' });
    const first = within(nickFavourites).getAllByRole('link')[0]!;
    expect(first).toHaveTextContent('Taco Bell');
    expect(first).toHaveTextContent('4.75');
    expect(first).toHaveTextContent('2 visits');
    expect(
      within(screen.getByRole('list', { name: 'Mitch’s least favourites' })).getAllByRole(
        'link',
      )[0],
    ).toHaveTextContent('Olive Garden');

    const types = screen.getByRole('table');
    expect(types).toHaveTextContent('Mexican and Tex-Mex');
    expect(types).toHaveTextContent('Best: Taco Bell (4.25)');
  });
});

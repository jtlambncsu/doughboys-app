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
    slug: 'Taco Bell 2 with Jon Gabrus',
    number: '86',
    restaurant: 'Taco Bell',
    releaseDate: '2017-01-26',
    averageForks: 4.67,
    guests: ['Jon Gabrus'],
    ratings: [r('Nick Wiger', 5), r('Mike Mitchell', 4), r('Jon Gabrus', 5)],
  });
  db.add({
    slug: 'Small Cheval with Jon Gabrus',
    number: '350',
    restaurant: 'Small Cheval',
    releaseDate: '2023-03-02',
    averageForks: 4.33,
    guests: ['Jon "The LGBTQanon Shaman" Gabrus', 'Alana Johnston 🔪'],
    ratings: [r('Nick Wiger', 4), r('Jon Gabrus', 4.5), r('Alana Johnston', 4.5)],
  });
  db.add({
    slug: 'Wawa with Carl Tart',
    number: '400',
    restaurant: 'Wawa',
    releaseDate: '2024-01-04',
    guests: ['Carl Tart', 'Alana Johnston🔪'],
  });
}

describe('guests', () => {
  it('lists guests by how often they have been on, and searches nicknames', async () => {
    seed();
    renderApp('/guests');

    const repeat = await screen.findByRole('region', { name: /Repeat guests/ });
    expect(
      within(repeat)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([expect.stringContaining('Alana Johnston'), expect.stringContaining('Jon Gabrus')]);
    expect(screen.getByRole('region', { name: /One-time guests/ })).toHaveTextContent('Carl Tart');

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search guests' }), 'shaman');
    expect(screen.getAllByRole('link', { name: /Gabrus/ })).toHaveLength(1);
    expect(screen.queryByText('Carl Tart')).not.toBeInTheDocument();
  });

  it("shows a guest's scores, average, plates and episodes", async () => {
    seed();
    renderApp('/guests/jon-gabrus');

    expect(
      await screen.findByRole('heading', { name: 'Jon Gabrus', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText('“The LGBTQanon Shaman”')).toBeInTheDocument();
    expect(screen.getByText('Their average').parentElement).toHaveTextContent('4.75 forks');

    const scores = screen.getByRole('region', { name: 'Their scores' });
    expect(
      within(scores)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([
      expect.stringMatching(/Small Cheval.*4\.5 forks/),
      expect.stringMatching(/Taco Bell.*5 forks/),
    ]);
    expect(
      within(screen.getByRole('list', { name: 'Episodes' })).getAllByRole('link'),
    ).toHaveLength(2);
  });

  it('links guests from an episode page', async () => {
    seed();
    renderApp(`/episodes/${encodeURIComponent('Wawa with Carl Tart')}`);

    await userEvent.click(await screen.findByRole('link', { name: 'Alana Johnston🔪' }));
    expect(
      await screen.findByRole('heading', { name: 'Alana Johnston', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Often on with' })).not.toBeInTheDocument();
  });

  it('shows the not-found page for an unknown guest', async () => {
    renderApp('/guests/nobody');
    expect(await screen.findByText("That page doesn't exist.")).toBeInTheDocument();
  });
});

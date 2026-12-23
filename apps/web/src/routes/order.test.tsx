import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db } from '@/test/server';
import { renderApp } from '@/test/renderApp';

function seed() {
  db.add({
    slug: 'Taco Bell with Jon Gabrus',
    restaurant: 'Taco Bell',
    releaseDate: '2019-01-07',
    audioInsights: {
      items: [
        { item: 'Crunchwrap Supreme', person: 'Nick Wiger', verdict: 'loved', note: 'perfect' },
        { item: 'Nacho Fries', person: 'Mike Mitchell', verdict: 'disliked', note: 'soggy' },
      ],
      snackOrWack: [
        { item: 'Baja Blast', person: 'Tiger Wiger', verdict: 'snack' },
        { item: 'Doritos Locos', person: 'Nick Wiger', verdict: 'snack' },
        { item: 'Cinnabon Delights', person: 'Nick Wiger', verdict: 'wack' },
      ],
      scoreChanges: [],
    },
  });
  db.add({
    slug: 'Wendy’s with Carl Tart',
    restaurant: 'Wendy’s',
    releaseDate: '2020-01-07',
    audioInsights: {
      items: [{ item: 'Frosty', person: 'Nick Wiger', verdict: 'loved', note: '' }],
      snackOrWack: [],
      scoreChanges: [],
    },
  });
}

describe('what should I order?', () => {
  it('lists dishes to order and skip, and searches by dish', async () => {
    seed();
    renderApp('/stats');
    await userEvent.click(await screen.findByRole('link', { name: /What should I order/ }));

    const list = await screen.findByRole('list', { name: 'Chains' });
    const tacoBell = within(list).getByRole('list', { name: 'Taco Bell dishes' });
    expect(within(tacoBell).getByLabelText('Order').parentElement).toHaveTextContent(
      'Crunchwrap Supreme',
    );
    expect(within(tacoBell).getByLabelText('Skip').parentElement).toHaveTextContent(
      /Nacho Fries.*soggy/,
    );

    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search chains or dishes' }),
      'frosty',
    );
    expect(screen.getByRole('list', { name: 'Chains' })).toHaveTextContent('Wendy’s');
    expect(screen.queryByText('Taco Bell')).not.toBeInTheDocument();
  });
});

describe('Snack or Wack', () => {
  it('tallies calls and filters them', async () => {
    seed();
    renderApp('/snack-or-wack');

    expect(await screen.findByRole('list', { name: 'Tally' })).toHaveTextContent(
      'Nick Wiger67% Snack · 3 calls',
    );
    expect(within(screen.getByRole('list', { name: 'Calls' })).getAllByRole('link')).toHaveLength(
      3,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Wack' }));
    const calls = within(screen.getByRole('list', { name: 'Calls' })).getAllByRole('link');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveTextContent('Cinnabon Delights');
  });
});

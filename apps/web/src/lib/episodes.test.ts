import { describe, expect, it } from 'vitest';
import type { EpisodeSummary } from '@doughboys-app/shared';
import { latestEpisode } from './episodes';

const episode = (slug: string, releaseDate?: string) =>
  ({ slug, title: slug, series: 'main', guests: [], releaseDate }) as EpisodeSummary;

describe('latestEpisode', () => {
  it('picks the newest release date, ignoring undated episodes', () => {
    expect(
      latestEpisode([episode('a', '2024-01-01'), episode('b'), episode('c', '2025-06-01')])?.slug,
    ).toBe('c');
  });

  it('is undefined when nothing has a date', () => {
    expect(latestEpisode([episode('a')])).toBeUndefined();
  });
});

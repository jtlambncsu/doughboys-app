import { createFileRoute, Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

export const Route = createFileRoute('/stats')({
  component: Stats,
});

/** Every stats page, in one place so the main menu stays short. */
const PAGES = [
  {
    to: '/tastes',
    title: 'Nick and Mitch’s tastes',
    blurb: 'What each host loves and can’t stand, by kind of dish and food type.',
  },
  {
    to: '/score-changes',
    title: '“I’m changing my score”',
    blurb: 'Every mid-episode score change, and who changes their mind most.',
  },
  {
    to: '/order',
    title: 'What should I order?',
    blurb: 'The best dishes at every chain, and the ones to skip. Search a chain or a dish.',
  },
  {
    to: '/snack-or-wack',
    title: 'Snack or Wack',
    blurb: 'Every Snack or Wack call, and who says Snack most.',
  },
  {
    to: '/rankings',
    title: 'Rankings',
    blurb:
      'Each host’s favourite chains, scores by food type, and the harshest and kindest scorers.',
  },
  {
    to: '/menu',
    title: 'Menu hall of fame',
    blurb: 'The dishes they loved and hated most, and the ones ordered most.',
  },
  {
    to: '/eras',
    title: 'Era changes',
    blurb: 'How the scores, the guests and the bits shifted over the years.',
  },
  {
    to: '/nick-vs-mitch',
    title: 'Nick vs. Mitch',
    blurb: 'How the hosts’ scores compare, head to head and year by year.',
  },
] as const;

function Stats() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold">Stats</h1>
        <p className="text-muted-foreground text-sm">Numbers from every episode the wiki lists.</p>
      </div>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border" aria-label="Stats pages">
        {PAGES.map((page) => (
          <li key={page.to}>
            <Link to={page.to} className="hover:bg-accent flex items-center gap-3 px-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{page.title}</span>
                <span className="text-muted-foreground block text-sm">{page.blurb}</span>
              </span>
              <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

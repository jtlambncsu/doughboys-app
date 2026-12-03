import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { EpisodeDetails, Quote } from '@doughboys-app/shared';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';

/** Text with blank-line paragraph breaks, as the parser stores it. */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {text.split('\n\n').map((paragraph, i) => (
        <p key={i} className="mb-3 last:mb-0">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

function QuoteBlock({ quote }: { quote: Quote }) {
  return (
    <figure className="border-primary/60 border-l-2 pl-3">
      <blockquote className="space-y-1">
        {/* Back-and-forth quotes come as one line per speaker. */}
        {quote.text.split('\n').map((line, i) => (
          <p key={i}>“{line.trim()}”</p>
        ))}
      </blockquote>
      {quote.author && (
        <figcaption className="text-muted-foreground mt-1 text-sm">— {quote.author}</figcaption>
      )}
    </figure>
  );
}

const QUOTES_SHOWN = 3;

function Quotes({ quotes }: { quotes: Quote[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? quotes : quotes.slice(0, QUOTES_SHOWN);
  return (
    <section aria-labelledby="quotes" className="space-y-3">
      <h2 id="quotes" className="font-heading text-lg font-semibold">
        Quotes
      </h2>
      <div className="space-y-4">
        {shown.map((quote, i) => (
          <QuoteBlock key={i} quote={quote} />
        ))}
      </div>
      {quotes.length > QUOTES_SHOWN && (
        <Button variant="outline" size="sm" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `Show all ${quotes.length} quotes`}
        </Button>
      )}
    </section>
  );
}

/** The segments and extras from the episode's wiki page, below the ratings. */
export function EpisodeExtras({ details }: { details: EpisodeDetails }) {
  return (
    <>
      {details.snackOrWack && (
        <section aria-labelledby="snack-or-wack" className="bg-card rounded-xl border p-4">
          <h2 id="snack-or-wack" className="font-heading mb-2 text-lg font-semibold">
            Snack or Wack
          </h2>
          <Paragraphs text={details.snackOrWack} className="text-sm" />
        </section>
      )}

      {details.quotes.length > 0 && <Quotes quotes={details.quotes} />}

      {details.intro && (
        <Accordion type="single" collapsible className="rounded-xl border px-4">
          <AccordionItem value="intro" className="border-b-0">
            <AccordionTrigger className="font-heading text-base">Nick’s intro</AccordionTrigger>
            <AccordionContent>
              <Paragraphs text={details.intro} className="text-sm leading-relaxed" />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      {details.roasts.length > 0 && (
        <section aria-labelledby="roast-spoonman" className="space-y-2">
          <h2 id="roast-spoonman" className="font-heading text-lg font-semibold">
            Roast Spoonman
          </h2>
          <div className="space-y-3">
            {details.roasts.map((roast, i) => (
              <QuoteBlock key={i} quote={roast} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

const RELATED_SHOWN = 6;

/** Other episodes the wiki links to: small chips at the end of the page. */
export function RelatedEpisodes({ slugs }: { slugs: string[] }) {
  const [showAll, setShowAll] = useState(false);
  if (!slugs.length) return null;
  const shown = showAll ? slugs : slugs.slice(0, RELATED_SHOWN);
  return (
    <section aria-labelledby="related" className="space-y-2 border-t pt-4">
      <h2 id="related" className="text-muted-foreground text-sm font-semibold">
        Related episodes
      </h2>
      <ul className="flex flex-wrap gap-1.5">
        {shown.map((slug) => (
          <li key={slug} className="max-w-full">
            <Link
              to="/episodes/$slug"
              params={{ slug }}
              className="bg-muted hover:bg-accent block max-w-full truncate rounded-full px-2.5 py-1 text-xs"
            >
              {slug}
            </Link>
          </li>
        ))}
        {slugs.length > RELATED_SHOWN && (
          <li>
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="text-primary px-2 py-1 text-xs underline underline-offset-4"
            >
              {showAll ? 'Show fewer' : `+${slugs.length - RELATED_SHOWN} more`}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

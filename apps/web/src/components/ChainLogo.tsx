import { useState, type CSSProperties } from 'react';
import { LOGO_TOKEN, logoUrl } from '@/lib/logos';
import { cn } from '@/lib/utils';

/** The same chain always gets the same color. */
function hueFor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s&]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
  return (
    words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)
  ).toUpperCase();
}

/**
 * The chain's logo from Logo.dev when we know its website, otherwise (or if the image fails)
 * a softly tinted tile with its initials.
 */
export function ChainLogo({
  name,
  domain,
  size = 40,
  className,
}: {
  name: string;
  domain?: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const box = cn('shrink-0 overflow-hidden rounded-xl', className);

  if (LOGO_TOKEN && domain && !failed) {
    const src = logoUrl(domain, size);
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn(box, 'bg-white object-contain')}
        style={{ width: size, height: size }}
      />
    );
  }

  // A soft tile tinted with the chain's hue, so missing logos sit quietly next to real ones.
  return (
    <span
      aria-hidden
      className={cn(
        box,
        'font-heading flex items-center justify-center font-semibold',
        'bg-[hsl(var(--hue)_45%_90%)] text-[hsl(var(--hue)_40%_32%)]',
        'dark:bg-[hsl(var(--hue)_25%_20%)] dark:text-[hsl(var(--hue)_55%_75%)]',
      )}
      style={
        {
          width: size,
          height: size,
          fontSize: size * 0.38,
          '--hue': hueFor(name),
        } as CSSProperties
      }
    >
      {initials(name)}
    </span>
  );
}

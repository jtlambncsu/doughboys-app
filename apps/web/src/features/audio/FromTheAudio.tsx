import { AudioLines } from 'lucide-react';

/** The tag on everything read from an episode's audio (ADRs 0016, 0019). */
export function FromTheAudio() {
  return (
    <span className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
      <AudioLines className="size-3" aria-hidden />
      From the audio
    </span>
  );
}

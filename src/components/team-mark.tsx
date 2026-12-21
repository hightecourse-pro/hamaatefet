/**
 * The team's mark – an envelope with a heart, המעטפת's own sign – where a post is the
 * team's and not one member's (the owner, 21.12: the Q&A avatar instead of a question mark).
 */
export function TeamMark({ size = 22 }: { size?: number }) {
  return (
    <svg data-testid="team-mark" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="5" width="19" height="14" rx="2.6" />
      <path d="M2.5 7.6l6.6 4.2M21.5 7.6l-6.6 4.2" />
      <path d="M12 16.4c-2-1.7-3.3-2.8-3.3-4.1a1.8 1.8 0 0 1 3.3-1.1 1.8 1.8 0 0 1 3.3 1.1c0 1.3-1.3 2.4-3.3 4.1z" fill="currentColor" stroke="none" />
    </svg>
  );
}

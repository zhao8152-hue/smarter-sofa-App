// Side elevation of each recliner, with a shared seat base and two articulated sections.
export function Posture({ back, leg }: { back: number; leg: number }) {
  const head = back * 0.85 + 8;
  const foot = leg * 0.91 + 6;
  return (
    <svg
      viewBox="0 0 78 56"
      width="69"
      fill="none"
      aria-hidden
      stroke="currentColor"
      strokeWidth="2.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M27 44h19l-2 6H29Z" opacity=".18" fill="currentColor" stroke="none" />
      <path d="M28 49h17" strokeWidth="2.15" />
      <g transform={`rotate(${-head} 24 38)`}>
        <path d="M20 38V15" strokeWidth="5.2" opacity=".55" />
        <circle cx="28" cy="10" r="4.6" fill="currentColor" stroke="none" />
        <path d="M28 20V32Q28 36 32 36" strokeWidth="5.4" />
      </g>
      <path d="M21 42H48" strokeWidth="5" opacity=".55" />
      <path d="M24 36h24" strokeWidth="5.4" />
      <g transform={`rotate(${-foot} 48 36)`}>
        <path d="M48 36v13" strokeWidth="5.4" />
        <path d="M42 42v7" strokeWidth="4.6" opacity=".55" />
      </g>
    </svg>
  );
}

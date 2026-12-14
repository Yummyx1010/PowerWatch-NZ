export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 25V7l10 14V7" />
      <path d="M17 7h10L17 25h10" />
      <circle cx="16" cy="16" r="2.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

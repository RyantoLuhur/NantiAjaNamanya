export function PlotosMark({ className = "" }: { className?: string }) {
  return <svg className={className} width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M8 26A13 13 0 1 1 27 9M10 22A9 9 0 1 1 24 12M13 19A5 5 0 1 1 20 15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="m16 16 12-12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><circle cx="16" cy="16" r="2" fill="currentColor"/>
  </svg>;
}

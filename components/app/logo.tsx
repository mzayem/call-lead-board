import { cn } from "@/lib/utils";

/**
 * Techstersol truck mark with the speed lines swapped for a phone handset + signal arcs
 * (dispatch = calls). Truck stays orange; handset/wheels follow the current text colour.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 10 138 74" role="img" aria-label="Dispatch Desk" className={cn("h-7 w-auto text-foreground", className)}>
      <defs>
        <linearGradient id="dd-g" gradientUnits="userSpaceOnUse" x1="36" y1="14" x2="136" y2="76">
          <stop offset="0" stopColor="#FFC24D" /><stop offset=".55" stopColor="#F5A524" /><stop offset="1" stopColor="#E8860C" />
        </linearGradient>
      </defs>
      <path d="M48 14H98V64H77.53A13 13 0 0 0 54.47 64H40V22Z" fill="url(#dd-g)" />
      <path d="M102 26H120L134 44V64H129.53A13 13 0 0 0 106.47 64H102ZM108 32H117L126 43H108Z" fill="url(#dd-g)" fillRule="evenodd" />
      <path d="M56 70a10 10 0 1 0 20 0a10 10 0 1 0 -20 0ZM62 70a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z" fill="currentColor" fillRule="evenodd" />
      <path d="M108 70a10 10 0 1 0 20 0a10 10 0 1 0 -20 0ZM114 70a4 4 0 1 0 8 0a4 4 0 1 0 -8 0Z" fill="currentColor" fillRule="evenodd" />
      <g transform="translate(3 26) scale(1.3)" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" />
        <path d="M13 2a9 9 0 0 1 9 9" /><path d="M13 6a5 5 0 0 1 5 5" />
      </g>
    </svg>
  );
}

export function Logo({ className, showText = true }: { className?: string; showText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      {showText && <span className="font-semibold tracking-tight">Dispatch <span className="text-primary">Desk</span></span>}
    </span>
  );
}

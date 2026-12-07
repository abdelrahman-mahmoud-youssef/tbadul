'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isCurrent } from './current-route';

interface NavLinkProps {
  readonly href: string;
  readonly except?: readonly string[];
  readonly icon: ReactNode;
  readonly label: string;
  readonly variant: 'side' | 'bar';
}

const styles = {
  side: {
    base: 'flex min-h-touch w-full items-center gap-3 rounded-xl border-s-4 px-3 font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-5',
    current: 'border-primary bg-secondary text-secondary-foreground',
    idle: 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
  },
  bar: {
    base: 'flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-6',
    current: 'bg-primary text-primary-foreground',
    idle: 'text-muted-foreground hover:bg-muted hover:text-foreground',
  },
} as const;

export function NavLink({ href, except = [], icon, label, variant }: NavLinkProps) {
  const current = isCurrent(usePathname(), href, except);
  const style = styles[variant];
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        const drawer = event.currentTarget.closest<HTMLElement>('[popover]');
        if (drawer?.matches(':popover-open') === true) drawer.hidePopover();
      }}
      className={`${style.base} ${current ? style.current : style.idle}`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </Link>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { currentOf } from './current-route';

interface TitleEntry {
  readonly href: string;
  readonly except?: readonly string[];
  readonly label: string;
}

interface HeaderTitleProps {
  readonly entries: readonly TitleEntry[];
  readonly root: { readonly href: string; readonly label: string };
  readonly label: string;
}

export function HeaderTitle({ entries, root, label }: HeaderTitleProps) {
  const current = currentOf(usePathname(), entries);
  return (
    <nav aria-label={label} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-2">
        <li className="hidden text-muted-foreground lg:block">
          <Link
            href={root.href}
            className="rounded-md hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {root.label}
          </Link>
        </li>
        {current !== undefined && (
          <>
            <li aria-hidden="true" className="hidden text-muted-foreground lg:block">
              /
            </li>
            <li aria-current="page" className="truncate text-lg font-bold lg:text-base">
              {current.label}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

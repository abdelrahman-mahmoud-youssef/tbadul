'use client';

import { Search } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { RouteEntry } from '@/lib/route-search';

const SearchPalette = lazy(() => import('./search-palette'));

export interface SearchCopy {
  readonly open: string;
  readonly placeholder: string;
  readonly label: string;
  readonly results: string;
  readonly empty: string;
  readonly close: string;
}

interface SearchLauncherProps {
  readonly entries: readonly RouteEntry[];
  readonly copy: SearchCopy;
}

const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function SearchLauncher({ entries, copy }: SearchLauncherProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (shortcut || (event.key === '/' && !typing(event.target))) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        className="flex min-h-touch items-center gap-2 rounded-xl border border-input bg-card px-3 text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:w-72 lg:w-80 [&_svg]:size-5"
      >
        <Search aria-hidden="true" />
        <span className="max-md:sr-only">{copy.open}</span>
        <kbd
          aria-hidden="true"
          className="ms-auto hidden rounded-md border border-border px-1.5 text-xs md:inline"
        >
          /
        </kbd>
      </button>
      {open && (
        <Suspense fallback={null}>
          <SearchPalette
            entries={entries}
            copy={copy}
            onClose={() => {
              setOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}

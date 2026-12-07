'use client';

import { CornerDownLeft, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { searchRoutes, type RouteEntry } from '@/lib/route-search';
import type { SearchCopy } from './search-launcher';

interface SearchPaletteProps {
  readonly entries: readonly RouteEntry[];
  readonly copy: SearchCopy;
  readonly onClose: () => void;
}

export default function SearchPalette({ entries, copy, onClose }: SearchPaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const results = searchRoutes(entries, query);
  const selected = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const go = (entry: RouteEntry | undefined) => {
    if (entry === undefined) return;
    dialog.current?.close();
    router.push(entry.href);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={copy.label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
      className="m-auto mt-[12dvh] w-[min(36rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-foreground/30"
    >
      <div className="flex items-center gap-2 border-b border-border p-3">
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results.length > 0 ? `${listId}-${String(selected)}` : undefined}
          aria-label={copy.label}
          placeholder={copy.placeholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((selected + 1) % Math.max(results.length, 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((selected - 1 + results.length) % Math.max(results.length, 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              go(results[selected]);
            }
          }}
          className="min-h-touch flex-1 rounded-lg bg-transparent px-2 text-base outline-none"
        />
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="grid size-touch place-items-center rounded-lg text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X aria-hidden="true" className="size-5" />
          <span className="sr-only">{copy.close}</span>
        </button>
      </div>
      {results.length === 0 ? (
        <p className="p-6 text-center text-muted-foreground">{copy.empty}</p>
      ) : (
        <ul
          id={listId}
          role="listbox"
          aria-label={copy.results}
          className="max-h-[50dvh] overflow-y-auto p-2"
        >
          {results.map((entry, index) => (
            <li
              key={entry.href}
              id={`${listId}-${String(index)}`}
              role="option"
              aria-selected={index === selected}
            >
              <Link
                href={entry.href}
                tabIndex={-1}
                onClick={() => dialog.current?.close()}
                onMouseEnter={() => {
                  setActive(index);
                }}
                className={`flex min-h-touch items-center gap-3 rounded-xl px-3 ${
                  index === selected ? 'bg-secondary text-secondary-foreground' : ''
                }`}
              >
                <span className="flex-1 font-medium">{entry.label}</span>
                <span className="text-sm text-muted-foreground">{entry.group}</span>
                {index === selected && (
                  <CornerDownLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}

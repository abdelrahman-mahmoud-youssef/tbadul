'use client';

import type { Announcement } from '@engagement-exchange/contracts';
import { Megaphone, X } from 'lucide-react';
import { useState } from 'react';

export interface AnnouncementCopy {
  readonly label: string;
  readonly dismiss: string;
}

interface AnnouncementBannerProps {
  readonly announcement: Announcement;
  readonly copy: AnnouncementCopy;
  readonly onDismiss: (id: string) => Promise<unknown>;
}

export function AnnouncementBanner({ announcement, copy, onDismiss }: AnnouncementBannerProps) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <aside
      aria-label={copy.label}
      className="flex items-start gap-3 border-b border-border bg-secondary px-4 py-3 text-secondary-foreground md:px-8"
    >
      <Megaphone aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <p className="flex-1">
        {announcement.body}
        {announcement.link !== undefined && (
          <>
            {' '}
            <a
              href={announcement.link.url}
              rel="noopener noreferrer"
              target="_blank"
              className="font-medium underline underline-offset-4"
            >
              {announcement.link.label}
            </a>
          </>
        )}
      </p>
      <button
        type="button"
        aria-label={copy.dismiss}
        onClick={() => {
          setOpen(false);
          void onDismiss(announcement.id);
        }}
        className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-background/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </aside>
  );
}

import type { Platform } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { LocaleLink } from '@/i18n/locale-link';
import type { AppPath } from '@/i18n/paths';
import { PlatformIcon } from './platform-icon';

interface PlatformTabsProps {
  readonly live: readonly Platform[];
  readonly selected: Platform;
  readonly path: AppPath;
}

export async function PlatformTabs({ live, selected, path }: PlatformTabsProps) {
  const t = await getTranslations('platforms');
  return (
    <nav aria-label={t('choose')}>
      <ul className="flex flex-wrap gap-2">
        {live.map((id) => (
          <li key={id}>
            <LocaleLink
              href={`${path}?platform=${id}`}
              aria-current={id === selected ? 'page' : undefined}
              className={`flex min-h-touch items-center gap-2 rounded-full border py-1 ps-1 pe-4 ${
                id === selected
                  ? 'border-primary bg-secondary'
                  : 'border-border bg-card hover:bg-muted'
              }`}
            >
              <PlatformIcon id={id} small />
              <span className="font-medium">{t(`${id}.name`)}</span>
            </LocaleLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

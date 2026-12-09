import type { Platform, TargetKind } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { PlatformIcon } from '@/components/platform/platform-icon';
import { LocaleLink } from '@/i18n/locale-link';
import { campaignKindsOf, kindLabelOf } from '@/lib/platforms';

interface ServicePickerProps {
  readonly live: readonly Platform[];
  readonly platform: Platform;
  readonly kind: TargetKind;
}

export async function ServicePicker({ live, platform, kind }: ServicePickerProps) {
  const [t, names, vocabulary] = await Promise.all([
    getTranslations('campaigns.service'),
    getTranslations('platforms'),
    getTranslations('exchange'),
  ]);
  const services = live.flatMap((id) => campaignKindsOf(id).map((each) => ({ id, kind: each })));
  return (
    <nav aria-labelledby="service-title" className="flex flex-col gap-3">
      <h2 id="service-title" className="font-bold">
        {t('title')}
      </h2>
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
        {services.map((service) => {
          const selected = service.id === platform && service.kind === kind;
          return (
            <li key={`${service.id}-${service.kind}`}>
              <LocaleLink
                href={`/campaigns/new?platform=${service.id}&kind=${service.kind}`}
                aria-current={selected ? 'page' : undefined}
                className={`flex min-h-touch items-center gap-2 rounded-2xl border p-2 ${
                  selected ? 'border-primary bg-secondary' : 'border-border bg-card hover:bg-muted'
                }`}
              >
                <PlatformIcon id={service.id} small />
                <span className="flex flex-col">
                  <span className="font-medium">{names(`${service.id}.name`)}</span>
                  <span className="text-sm text-muted-foreground">
                    {vocabulary(`kinds.${kindLabelOf(service.kind, service.id)}`)}
                  </span>
                </span>
              </LocaleLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

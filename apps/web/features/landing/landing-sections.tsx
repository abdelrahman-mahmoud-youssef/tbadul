import { featuresResponse } from '@engagement-exchange/contracts';
import { Megaphone, UserRound } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { formatNumber } from '@/lib/format';
import { serverRequest } from '@/lib/server-api';

const audiences = [
  { key: 'advertisers', icon: Megaphone },
  { key: 'performers', icon: UserRound },
] as const;

const flow = ['fund', 'reserve', 'check', 'pay'] as const;

const enabled = async (): Promise<boolean> => {
  try {
    return (await serverRequest(featuresResponse, '/features')).features.landing;
  } catch {
    return false;
  }
};

export async function LandingSections() {
  const [t, on] = await Promise.all([getTranslations('landing'), enabled()]);
  if (!on) return null;
  return (
    <>
      <section aria-labelledby="audiences-title" className="flex flex-col gap-6">
        <h2 id="audiences-title" className="text-2xl font-bold md:text-3xl">
          {t('audiencesTitle')}
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {audiences.map(({ key, icon: Icon }) => (
            <article
              key={key}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6"
            >
              <Icon aria-hidden="true" className="size-8 text-primary" />
              <h3 className="text-xl font-bold">{t(`${key}Title`)}</h3>
              <p className="leading-[1.8] text-muted-foreground">{t(`${key}Body`)}</p>
            </article>
          ))}
        </div>
      </section>
      <section aria-labelledby="flow-title" className="flex flex-col gap-6">
        <h2 id="flow-title" className="text-2xl font-bold md:text-3xl">
          {t('flowTitle')}
        </h2>
        <ol className="grid gap-4 md:grid-cols-4">
          {flow.map((key, index) => (
            <li
              key={key}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
            >
              <span className="grid size-10 place-items-center rounded-full bg-primary font-bold text-primary-foreground">
                {formatNumber(index + 1)}
              </span>
              <p className="leading-[1.8]">{t(`flow.${key}`)}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

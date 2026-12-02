import { campaignAnalyticsResponse, type AnalyticsDay } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { formatNumber } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const series = [
  ['delivered', 'fill-primary', 'bg-primary'],
  ['released', 'fill-accent-foreground', 'bg-accent-foreground'],
  ['reversed', 'fill-destructive', 'bg-destructive'],
] as const;

const barWidth = 6;
const groupWidth = barWidth * series.length + 6;
const chartHeight = 120;

function DayChart({
  days,
  label,
}: {
  readonly days: readonly AnalyticsDay[];
  readonly label: string;
}) {
  const peak = Math.max(1, ...days.flatMap((day) => [day.delivered, day.released, day.reversed]));
  const width = Math.max(groupWidth, days.length * groupWidth);
  return (
    <svg
      viewBox={`0 0 ${String(width)} ${String(chartHeight)}`}
      role="img"
      aria-label={label}
      className="h-32 w-full"
      preserveAspectRatio="none"
    >
      {days.map((day, index) =>
        series.map(([key, fill], position) => {
          const height = (day[key] / peak) * (chartHeight - 4);
          return (
            <rect
              key={`${day.day}-${key}`}
              x={index * groupWidth + position * barWidth + 3}
              y={chartHeight - height}
              width={barWidth - 1}
              height={height}
              rx={1}
              className={fill}
            />
          );
        }),
      )}
    </svg>
  );
}

export async function CampaignAnalytics({ id }: { readonly id: string }) {
  const [t, { analytics }] = await Promise.all([
    getTranslations('campaignAnalytics'),
    serverRequest(campaignAnalyticsResponse, `/campaigns/${id}/analytics`),
  ]);
  const tiles = [
    ['delivered', formatNumber(analytics.delivered)],
    ['holding', formatNumber(analytics.holding)],
    ['released', formatNumber(analytics.released)],
    ['reversed', formatNumber(analytics.reversed)],
    ['spent', formatMoney(analytics.spent)],
    ['refunded', formatMoney(analytics.refunded)],
  ] as const;

  return (
    <section
      aria-labelledby="campaign-analytics"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <h2 id="campaign-analytics" className="text-lg font-bold">
        {t('title')}
      </h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tiles.map(([key, value]) => (
          <div key={key} className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{t(`tiles.${key}`)}</dt>
            <dd className="text-xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {analytics.days.length === 0 ? (
        <p className="text-muted-foreground">{t('noActivity')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <DayChart days={analytics.days} label={t('chartLabel')} />
          <ul className="flex flex-wrap gap-4 text-sm" aria-hidden="true">
            {series.map(([key, , swatch]) => (
              <li key={key} className="flex items-center gap-2">
                <span className={`size-3 rounded-sm ${swatch}`} />
                {t(`tiles.${key}`)}
              </li>
            ))}
          </ul>
          <table className="sr-only">
            <caption>{t('chartLabel')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('day')}</th>
                {series.map(([key]) => (
                  <th key={key} scope="col">
                    {t(`tiles.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {analytics.days.map((day) => (
                <tr key={day.day}>
                  <th scope="row">{day.day}</th>
                  {series.map(([key]) => (
                    <td key={key}>{formatNumber(day[key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

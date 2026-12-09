import { statementPage, type WalletKind } from '@engagement-exchange/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime } from '@/lib/format';
import { formatMinor } from '@/lib/money';
import { serverRequest } from '@/lib/server-api';

const entryKinds = [
  'adjust',
  'fund',
  'release',
  'cancel_refund',
  'sweep',
  'payout_request',
  'payout_fail',
  'transfer',
] as const;

type EntryKind = (typeof entryKinds)[number];

const isEntryKind = (kind: string): kind is EntryKind => entryKinds.some((known) => known === kind);

export async function WalletStatement({ wallet }: { readonly wallet: WalletKind }) {
  const [t, vocabulary, statement] = await Promise.all([
    getTranslations('wallet'),
    getTranslations('exchange'),
    serverRequest(statementPage, `/wallet/entries?wallet=${wallet}&limit=20`),
  ]);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-bold">{t('statementTitle')}</h3>
      {statement.items.length === 0 ? (
        <p className="text-muted-foreground">{t('statementEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border">
          {statement.items.map((line) => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex flex-col">
                <span>
                  {isEntryKind(line.kind) ? vocabulary(`entryKinds.${line.kind}`) : line.kind}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(line.postedAt)}
                </span>
              </div>
              <span dir="ltr" className="font-bold">
                {formatMinor(BigInt(line.amountMinor))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

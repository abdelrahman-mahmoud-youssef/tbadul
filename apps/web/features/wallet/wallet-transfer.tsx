import { randomUUID } from 'node:crypto';
import { errorCode } from '@engagement-exchange/contracts';
import { ArrowLeftRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { fieldClass } from '@/lib/field-class';
import { transferEarnings } from './transfer-action';

interface WalletTransferProps {
  readonly done: boolean;
  readonly error: string | undefined;
}

export async function WalletTransfer({ done, error }: WalletTransferProps) {
  const [t, errors] = await Promise.all([
    getTranslations('wallet.transfer'),
    getTranslations('errors'),
  ]);
  const failure = errorCode.safeParse(error);
  const notice =
    error === 'invalid_amount'
      ? t('invalidAmount')
      : failure.success
        ? errors(failure.data)
        : done
          ? t('done')
          : '';

  return (
    <section
      aria-labelledby="transfer-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="transfer-title" className="flex items-center gap-2 text-lg font-bold">
          <ArrowLeftRight aria-hidden="true" className="size-5 text-primary" />
          {t('title')}
        </h2>
        <p className="text-muted-foreground">{t('lead')}</p>
      </div>
      <p
        role="status"
        className={`empty:hidden ${error === undefined ? 'text-primary' : 'text-destructive'}`}
      >
        {notice}
      </p>
      <form action={transferEarnings} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <input type="hidden" name="key" value={randomUUID()} />
        <div className="flex flex-1 flex-col gap-2">
          <label htmlFor="transfer-amount" className="font-medium">
            {t('amountLabel')}
          </label>
          <input
            id="transfer-amount"
            name="amount"
            inputMode="decimal"
            dir="ltr"
            required
            autoComplete="off"
            className={`${fieldClass} text-start`}
          />
        </div>
        <Button type="submit" size="lg">
          {t('submit')}
        </Button>
      </form>
    </section>
  );
}

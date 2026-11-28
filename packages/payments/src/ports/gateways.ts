import type { Money } from '@engagement-exchange/ledger';

export interface CheckoutRequest {
  readonly reference: string;
  readonly amount: Money;
}

export interface Checkout {
  readonly reference: string;
  readonly redirectUrl: string;
}

export interface PayoutRequest {
  readonly reference: string;
  readonly amount: Money;
  readonly destination: string;
}

export interface PayoutReceipt {
  readonly reference: string;
  readonly accepted: boolean;
}

export interface PaymentGateway {
  createCheckout(request: CheckoutRequest): Promise<Checkout>;
}

export interface PayoutGateway {
  sendPayout(request: PayoutRequest): Promise<PayoutReceipt>;
}

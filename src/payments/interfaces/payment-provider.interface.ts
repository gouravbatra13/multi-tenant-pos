import { PaymentStatus } from '../../common/enums/status.enum';

export const PAYMENT_PROVIDER = 'PAYMENT_PROVIDER';

export interface PaymentRequest {
  saleId: string;
  saleNumber: string;
  amount: number;
  merchantId: string;
  storeId: string;
  idempotencyKey: string;
}

export interface PaymentResult {
  status: PaymentStatus.SUCCESS | PaymentStatus.FAILED;
  transactionReference: string;
  rawResponse: Record<string, unknown>;
}

export interface PaymentProvider {
  getProviderName(): string;
  processPayment(request: PaymentRequest): Promise<PaymentResult>;
}

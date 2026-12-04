import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { PaymentStatus } from '../../common/enums/status.enum';
import {
  PaymentProvider,
  PaymentRequest,
  PaymentResult,
} from '../interfaces/payment-provider.interface';

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  constructor(private readonly configService: ConfigService) { }

  getProviderName(): string {
    return 'mock_payment_provider';
  }

  async processPayment(request: PaymentRequest): Promise<PaymentResult> {
    const configuredOutcome =
      this.configService.get<string>('MOCK_PAYMENT_DEFAULT_STATUS') ?? 'SUCCESS';

    const isSuccess = configuredOutcome.toUpperCase() !== 'FAILED';
    const transactionReference = `MOCK-TXN-${randomUUID().slice(0, 12).toUpperCase()}`;

    return {
      status: isSuccess ? PaymentStatus.SUCCESS : PaymentStatus.FAILED,
      transactionReference,
      rawResponse: {
        provider: this.getProviderName(),
        saleId: request.saleId,
        saleNumber: request.saleNumber,
        amount: request.amount,
        outcome: isSuccess ? 'APPROVED' : 'DECLINED',
        processedAt: new Date().toISOString(),
      },
    };
  }
}

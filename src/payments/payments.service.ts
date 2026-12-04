import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaymentStatus } from '../common/enums/status.enum';
import { Payment } from './entities/payment.entity';
import {
  PAYMENT_PROVIDER,
  PaymentProvider,
  PaymentRequest,
  PaymentResult,
} from './interfaces/payment-provider.interface';

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PAYMENT_PROVIDER)
    private readonly paymentProvider: PaymentProvider,
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
  ) { }

  getProviderName(): string {
    return this.paymentProvider.getProviderName();
  }

  async processPayment(
    paymentId: string,
    request: PaymentRequest,
  ): Promise<PaymentResult> {
    const existing = await this.paymentRepository.findOne({
      where: { id: paymentId },
    });

    if (existing && existing.status === PaymentStatus.SUCCESS) {
      return {
        status: PaymentStatus.SUCCESS,
        transactionReference: existing.transactionReference ?? '',
        rawResponse: existing.response ?? {},
      };
    }

    return this.paymentProvider.processPayment(request);
  }
}

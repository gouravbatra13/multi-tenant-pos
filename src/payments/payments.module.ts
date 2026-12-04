import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './entities/payment.entity';
import { PAYMENT_PROVIDER } from './interfaces/payment-provider.interface';
import { PaymentsService } from './payments.service';
import { MockPaymentProvider } from './providers/mock-payment.provider';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      useClass: MockPaymentProvider,
    },
    PaymentsService,
  ],
  exports: [PaymentsService, PAYMENT_PROVIDER, TypeOrmModule],
})
export class PaymentsModule { }

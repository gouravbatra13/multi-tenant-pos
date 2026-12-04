import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { PaymentStatus } from '../common/enums/status.enum';
import { Payment } from './entities/payment.entity';
import { PaymentProvider } from './interfaces/payment-provider.interface';
import { PaymentsService } from './payments.service';
import { MockPaymentProvider } from './providers/mock-payment.provider';

describe('PaymentsService & MockPaymentProvider', () => {
  describe('PaymentsService', () => {
    let service: PaymentsService;
    let paymentProvider: jest.Mocked<PaymentProvider>;
    let paymentRepository: jest.Mocked<Repository<Payment>>;

    beforeEach(() => {
      paymentProvider = {
        getProviderName: jest.fn().mockReturnValue('mock_payment_provider'),
        processPayment: jest.fn().mockResolvedValue({
          status: PaymentStatus.SUCCESS,
          transactionReference: 'TXN-NEW',
          rawResponse: { ok: true },
        }),
      };

      paymentRepository = {
        findOne: jest.fn(),
      } as unknown as jest.Mocked<Repository<Payment>>;

      service = new PaymentsService(paymentProvider, paymentRepository);
    });

    it('should delegate payment processing to injected PaymentProvider', async () => {
      paymentRepository.findOne.mockResolvedValue({
        id: 'pay-1',
        status: PaymentStatus.PENDING,
      } as Payment);

      const result = await service.processPayment('pay-1', {
        saleId: 'sale-1',
        saleNumber: 'SALE-1',
        amount: 50,
        merchantId: 'm1',
        storeId: 's1',
        idempotencyKey: 'key-1',
      });

      expect(result.status).toBe(PaymentStatus.SUCCESS);
      expect(result.transactionReference).toBe('TXN-NEW');
      expect(paymentProvider.processPayment).toHaveBeenCalledTimes(1);
    });

    it('should be retry-safe and not re-charge an already succeeded payment', async () => {
      paymentRepository.findOne.mockResolvedValue({
        id: 'pay-1',
        status: PaymentStatus.SUCCESS,
        transactionReference: 'TXN-EXISTING',
        response: { outcome: 'APPROVED' },
      } as unknown as Payment);

      const result = await service.processPayment('pay-1', {
        saleId: 'sale-1',
        saleNumber: 'SALE-1',
        amount: 50,
        merchantId: 'm1',
        storeId: 's1',
        idempotencyKey: 'key-1',
      });

      expect(result.status).toBe(PaymentStatus.SUCCESS);
      expect(result.transactionReference).toBe('TXN-EXISTING');
      expect(paymentProvider.processPayment).not.toHaveBeenCalled();
    });
  });

  describe('MockPaymentProvider', () => {
    it('should return SUCCESS when MOCK_PAYMENT_DEFAULT_STATUS is SUCCESS', async () => {
      const configService = {
        get: jest.fn().mockReturnValue('SUCCESS'),
      } as unknown as ConfigService;

      const provider = new MockPaymentProvider(configService);
      const result = await provider.processPayment({
        saleId: 'sale-1',
        saleNumber: 'SALE-1',
        amount: 25,
        merchantId: 'm1',
        storeId: 's1',
        idempotencyKey: 'k1',
      });

      expect(provider.getProviderName()).toBe('mock_payment_provider');
      expect(result.status).toBe(PaymentStatus.SUCCESS);
      expect(result.transactionReference).toMatch(/^MOCK-TXN-/);
    });

    it('should return FAILED when MOCK_PAYMENT_DEFAULT_STATUS is FAILED', async () => {
      const configService = {
        get: jest.fn().mockReturnValue('FAILED'),
      } as unknown as ConfigService;

      const provider = new MockPaymentProvider(configService);
      const result = await provider.processPayment({
        saleId: 'sale-1',
        saleNumber: 'SALE-1',
        amount: 25,
        merchantId: 'm1',
        storeId: 's1',
        idempotencyKey: 'k1',
      });

      expect(result.status).toBe(PaymentStatus.FAILED);
    });
  });
});

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { Role } from '../common/enums/role.enum';
import {
  IdempotencyStatus,
  PaymentStatus,
  ProductStatus,
  SaleStatus,
} from '../common/enums/status.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { IdempotencyService } from '../idempotency/idempotency.service';
import { Inventory } from '../inventory/entities/inventory.entity';
import { Payment } from '../payments/entities/payment.entity';
import { PaymentsService } from '../payments/payments.service';
import { Product } from '../products/entities/product.entity';
import { StoresService } from '../stores/stores.service';
import { Sale } from './entities/sale.entity';
import { SaleItem } from './entities/sale-item.entity';
import { SalesRepository } from './sales.repository';
import { SalesService } from './sales.service';

describe('SalesService', () => {
  const merchantId = 'merchant-a';
  const storeId = '11111111-1111-1111-1111-111111111111';
  const productId = '22222222-2222-2222-2222-222222222222';
  const user: AuthenticatedUser = {
    id: 'user-a',
    email: 'cashier.a@swazei-pos.local',
    name: 'Cashier A',
    role: Role.CASHIER,
    merchantId,
    storeIds: [storeId],
  };

  let salesService: SalesService;
  let salesRepository: jest.Mocked<SalesRepository>;
  let storesService: jest.Mocked<StoresService>;
  let paymentsService: jest.Mocked<PaymentsService>;
  let idempotencyService: jest.Mocked<IdempotencyService>;
  let cacheService: jest.Mocked<CacheService>;

  let inventoryRecord: Inventory;
  let saleRecord: Sale;
  let paymentRecord: Payment;
  let saleItemsSaved: SaleItem[];
  let mockQueryRunner: {
    connect: jest.Mock;
    startTransaction: jest.Mock;
    commitTransaction: jest.Mock;
    rollbackTransaction: jest.Mock;
    release: jest.Mock;
    manager: {
      findOne: jest.Mock;
      find: jest.Mock;
      create: jest.Mock;
      save: jest.Mock;
    };
  };
  let dataSource: jest.Mocked<DataSource>;

  beforeEach(() => {
    inventoryRecord = {
      id: 'inv-1',
      storeId,
      productId,
      quantity: 10,
      updatedAt: new Date(),
    } as Inventory;

    saleItemsSaved = [];
    saleRecord = {
      id: 'sale-1',
      merchantId,
      storeId,
      userId: user.id,
      saleNumber: 'SALE-123',
      subtotal: 50,
      total: 50,
      status: SaleStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      items: [],
      payments: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as Sale;

    paymentRecord = {
      id: 'pay-1',
      saleId: 'sale-1',
      provider: 'mock_payment_provider',
      transactionReference: null,
      amount: 50,
      status: PaymentStatus.PENDING,
      response: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Payment;

    mockQueryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager: {
        findOne: jest.fn(async (entity) => {
          if (entity === Product) {
            return {
              id: productId,
              merchantId,
              name: 'Arabica Beans',
              price: 25,
              status: ProductStatus.ACTIVE,
            };
          }
          if (entity === Inventory) return inventoryRecord;
          if (entity === Sale) return saleRecord;
          if (entity === Payment) return paymentRecord;
          return null;
        }),
        find: jest.fn(async (entity) => {
          if (entity === SaleItem) return saleItemsSaved;
          return [];
        }),
        create: jest.fn((_entity, data) => ({ ...data })),
        save: jest.fn(async (entity, data) => {
          if (entity === Sale) {
            saleRecord = { ...saleRecord, ...data, id: saleRecord.id };
            saleItemsSaved = (data.items as SaleItem[]) ?? saleItemsSaved;
            return saleRecord;
          }
          if (entity === Payment) {
            paymentRecord = { ...paymentRecord, ...data, id: paymentRecord.id };
            return paymentRecord;
          }
          return data;
        }),
      },
    };

    dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
      getRepository: jest.fn().mockReturnValue({
        update: jest.fn().mockResolvedValue(undefined),
      }),
    } as unknown as jest.Mocked<DataSource>;

    salesRepository = {
      findByIdWithDetails: jest.fn(async () => ({
        ...saleRecord,
        items: saleItemsSaved,
        payments: [paymentRecord],
      })),
      findAllByStore: jest.fn(),
    } as unknown as jest.Mocked<SalesRepository>;

    storesService = {
      findById: jest.fn().mockResolvedValue({
        id: storeId,
        merchantId,
      }),
    } as unknown as jest.Mocked<StoresService>;

    paymentsService = {
      getProviderName: jest.fn().mockReturnValue('mock_payment_provider'),
      processPayment: jest.fn(),
    } as unknown as jest.Mocked<PaymentsService>;

    idempotencyService = {
      computeRequestHash: jest.fn().mockReturnValue('hash-123'),
      acquire: jest.fn().mockResolvedValue({
        action: 'PROCEED',
        record: { id: 'idem-1', status: IdempotencyStatus.IN_PROGRESS },
      }),
      markCompleted: jest.fn().mockResolvedValue(undefined),
      markFailed: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<IdempotencyService>;

    cacheService = {
      delByPattern: jest.fn().mockResolvedValue(undefined),
      buildStoreInventoryPattern: jest
        .fn()
        .mockReturnValue(`pos:merchant:${merchantId}:store:${storeId}:inventory*`),
    } as unknown as jest.Mocked<CacheService>;

    salesService = new SalesService(
      salesRepository,
      storesService,
      paymentsService,
      idempotencyService,
      cacheService,
      dataSource,
    );
  });

  it('Test 1: should complete a sale with server-side pricing and deduct inventory', async () => {
    paymentsService.processPayment.mockResolvedValue({
      status: PaymentStatus.SUCCESS,
      transactionReference: 'MOCK-TXN-123',
      rawResponse: { outcome: 'APPROVED' },
    });

    const result = await salesService.createSale(user, storeId, 'key-1', {
      items: [{ productId, quantity: 2 }],
    });

    expect(result.status).toBe(SaleStatus.COMPLETED);
    expect(result.paymentStatus).toBe(PaymentStatus.SUCCESS);
    expect(result.total).toBe(50);
    expect(inventoryRecord.quantity).toBe(8);
    expect(saleItemsSaved[0].unitPrice).toBe(25);
    expect(saleItemsSaved[0].productName).toBe('Arabica Beans');
    expect(idempotencyService.markCompleted).toHaveBeenCalledTimes(1);
  });

  it('Test 2: should mark sale and payment FAILED and restore inventory on payment failure', async () => {
    paymentsService.processPayment.mockResolvedValue({
      status: PaymentStatus.FAILED,
      transactionReference: 'MOCK-TXN-FAIL',
      rawResponse: { outcome: 'DECLINED' },
    });

    const result = await salesService.createSale(user, storeId, 'key-2', {
      items: [{ productId, quantity: 3 }],
    });

    expect(result.status).toBe(SaleStatus.FAILED);
    expect(result.paymentStatus).toBe(PaymentStatus.FAILED);
    expect(inventoryRecord.quantity).toBe(10); // 10 - 3 + 3 = 10 restored
    expect(idempotencyService.markCompleted).toHaveBeenCalledTimes(1);
  });

  it('Test 3: should reject sale when requested quantity exceeds available inventory', async () => {
    await expect(
      salesService.createSale(user, storeId, 'key-3', {
        items: [{ productId, quantity: 25 }],
      }),
    ).rejects.toThrow(UnprocessableEntityException);

    expect(inventoryRecord.quantity).toBe(10);
    expect(paymentsService.processPayment).not.toHaveBeenCalled();
    expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
    expect(idempotencyService.markFailed).toHaveBeenCalled();
  });

  it('Test 5: should return cached response for duplicate Idempotency-Key without creating a second sale', async () => {
    const cachedSale = { ...saleRecord, status: SaleStatus.COMPLETED };
    idempotencyService.acquire.mockResolvedValue({
      action: 'RETURN_CACHED',
      response: cachedSale as unknown as Record<string, unknown>,
    });

    const result = await salesService.createSale(user, storeId, 'key-dup', {
      items: [{ productId, quantity: 2 }],
    });

    expect(result).toEqual(cachedSale);
    expect(dataSource.createQueryRunner).not.toHaveBeenCalled();
    expect(paymentsService.processPayment).not.toHaveBeenCalled();
  });

  it('should propagate 409 Conflict when Idempotency-Key is reused with different payload', async () => {
    idempotencyService.acquire.mockRejectedValue(
      new ConflictException('Different payload'),
    );

    await expect(
      salesService.createSale(user, storeId, 'key-conflict', {
        items: [{ productId, quantity: 5 }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should require Idempotency-Key header', async () => {
    await expect(
      salesService.createSale(user, storeId, undefined, {
        items: [{ productId, quantity: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should keep sale in PENDING_PAYMENT and not restore inventory if payment provider throws', async () => {
    paymentsService.processPayment.mockRejectedValue(new Error('Network timeout'));

    await expect(
      salesService.createSale(user, storeId, 'key-timeout', {
        items: [{ productId, quantity: 4 }],
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    expect(inventoryRecord.quantity).toBe(6); // Remains reserved, not restored
    expect(idempotencyService.markFailed).toHaveBeenCalledWith('idem-1', null);
  });

  describe('findAll', () => {
    it('should return paginated sales scoped by merchantId and storeId', async () => {
      salesRepository.findAllByStore.mockResolvedValue({
        items: [saleRecord],
        total: 1,
      });

      const result = await salesService.findAll(user, storeId, {
        page: 1,
        limit: 20,
      });

      expect(salesRepository.findAllByStore).toHaveBeenCalledWith(
        merchantId,
        storeId,
        { page: 1, limit: 20 },
      );
      expect(result).toEqual({
        data: [saleRecord],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
      });
    });

    it('should return empty data array and zero total when store has no sales', async () => {
      salesRepository.findAllByStore.mockResolvedValue({
        items: [],
        total: 0,
      });

      const result = await salesService.findAll(user, storeId, {
        page: 1,
        limit: 20,
      });

      expect(result).toEqual({
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
      });
    });
  });

  describe('findOne', () => {
    it('should return sale details scoped by merchantId and storeId', async () => {
      const result = await salesService.findOne(user, storeId, 'sale-1');

      expect(salesRepository.findByIdWithDetails).toHaveBeenCalledWith(
        'sale-1',
        merchantId,
        storeId,
      );
      expect(result.id).toBe('sale-1');
    });

    it('should throw NotFoundException when sale is not found or belongs to another tenant', async () => {
      salesRepository.findByIdWithDetails.mockResolvedValue(null);

      await expect(
        salesService.findOne(user, storeId, 'missing-sale'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});

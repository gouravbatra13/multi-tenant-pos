import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import {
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
import { CreateSaleDto } from './dto/create-sale.dto';
import { QuerySalesDto } from './dto/query-sales.dto';
import { SaleItem } from './entities/sale-item.entity';
import { Sale } from './entities/sale.entity';
import { SalesRepository } from './sales.repository';

interface AggregatedItem {
  productId: string;
  quantity: number;
}

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly storesService: StoresService,
    private readonly paymentsService: PaymentsService,
    private readonly idempotencyService: IdempotencyService,
    private readonly cacheService: CacheService,
    private readonly dataSource: DataSource,
  ) { }

  async createSale(
    user: AuthenticatedUser,
    storeId: string,
    idempotencyKey: string | undefined,
    dto: CreateSaleDto,
  ): Promise<Sale> {
    if (!idempotencyKey || idempotencyKey.trim().length === 0) {
      throw new BadRequestException('Idempotency-Key header is required');
    }

    const store = await this.storesService.findById(storeId);
    const merchantId = store.merchantId;
    const normalizedItems = this.aggregateAndSortItems(dto);
    const requestHash = this.idempotencyService.computeRequestHash({
      storeId,
      items: normalizedItems,
    });

    const acquisition = await this.idempotencyService.acquire(
      merchantId,
      storeId,
      idempotencyKey.trim(),
      requestHash,
    );

    if (acquisition.action === 'RETURN_CACHED') {
      return acquisition.response as unknown as Sale;
    }

    const idempotencyRecordId = acquisition.record.id;

    let reservedSale: Sale;
    let reservedPayment: Payment;

    // Step 1: Reserve inventory inside a short database transaction with pessimistic locking
    try {
      const reservation = await this.reserveInventoryAndCreateSale(
        merchantId,
        storeId,
        user.id,
        normalizedItems,
      );
      reservedSale = reservation.sale;
      reservedPayment = reservation.payment;
    } catch (error) {
      await this.idempotencyService.markFailed(idempotencyRecordId, null);
      throw error;
    }

    await this.cacheService.delByPattern(
      this.cacheService.buildStoreInventoryPattern(merchantId, storeId),
    );

    // Step 2: Process payment outside the database transaction
    let paymentResult;
    try {
      await this.markSalePendingPayment(reservedSale.id);

      paymentResult = await this.paymentsService.processPayment(reservedPayment.id, {
        saleId: reservedSale.id,
        saleNumber: reservedSale.saleNumber,
        amount: reservedSale.total,
        merchantId,
        storeId,
        idempotencyKey: idempotencyKey.trim(),
      });
    } catch (error) {
      // Uncertain payment outcome (e.g., timeout/network error):
      // Leave sale in PENDING_PAYMENT and do NOT restore inventory automatically.
      this.logger.error(
        `Payment processing error for sale ${reservedSale.id}: ${(error as Error).message}`,
      );
      await this.idempotencyService.markFailed(idempotencyRecordId, null);
      throw new ServiceUnavailableException(
        'Payment provider error; sale remains in PENDING_PAYMENT',
      );
    }

    // Step 3 or Step 4: Finalize sale and payment in a new database transaction
    if (paymentResult.status === PaymentStatus.SUCCESS) {
      await this.completeSaleTransaction(
        reservedSale.id,
        reservedPayment.id,
        paymentResult.transactionReference,
        paymentResult.rawResponse,
      );
    } else {
      await this.failSaleAndRestoreInventoryTransaction(
        reservedSale.id,
        reservedPayment.id,
        storeId,
        paymentResult.transactionReference,
        paymentResult.rawResponse,
      );

      await this.cacheService.delByPattern(
        this.cacheService.buildStoreInventoryPattern(merchantId, storeId),
      );
    }

    const finalSale = await this.salesRepository.findByIdWithDetails(
      reservedSale.id,
      merchantId,
      storeId,
    );

    if (!finalSale) {
      throw new NotFoundException('Sale record could not be retrieved');
    }

    await this.idempotencyService.markCompleted(
      idempotencyRecordId,
      finalSale as unknown as Record<string, unknown>,
    );

    return finalSale;
  }

  async findAll(user: AuthenticatedUser, storeId: string, query: QuerySalesDto) {
    const store = await this.storesService.findById(storeId);
    const merchantId = user.merchantId ?? store.merchantId;

    const { items, total } = await this.salesRepository.findAllByStore(
      merchantId,
      storeId,
      query,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(
    user: AuthenticatedUser,
    storeId: string,
    saleId: string,
  ): Promise<Sale> {
    const store = await this.storesService.findById(storeId);
    const merchantId = user.merchantId ?? store.merchantId;

    const sale = await this.salesRepository.findByIdWithDetails(
      saleId,
      merchantId,
      storeId,
    );
    if (!sale) {
      throw new NotFoundException('Sale not found');
    }

    return sale;
  }

  private aggregateAndSortItems(dto: CreateSaleDto): AggregatedItem[] {
    const quantities = new Map<string, number>();
    for (const item of dto.items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) ?? 0) + item.quantity,
      );
    }

    return Array.from(quantities.entries())
      .map(([productId, quantity]) => ({ productId, quantity }))
      .sort((a, b) => a.productId.localeCompare(b.productId));
  }

  private async reserveInventoryAndCreateSale(
    merchantId: string,
    storeId: string,
    userId: string,
    items: AggregatedItem[],
  ): Promise<{ sale: Sale; payment: Payment }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const productMap = new Map<string, Product>();
      for (const item of items) {
        const product = await queryRunner.manager.findOne(Product, {
          where: { id: item.productId, merchantId },
        });
        if (!product) {
          throw new NotFoundException(`Product ${item.productId} not found`);
        }
        if (product.status !== ProductStatus.ACTIVE) {
          throw new UnprocessableEntityException(
            `Product "${product.name}" is not active`,
          );
        }
        productMap.set(item.productId, product);
      }

      // Lock inventory rows in deterministic productId order to prevent deadlocks
      for (const item of items) {
        const inventory = await queryRunner.manager.findOne(Inventory, {
          where: { storeId, productId: item.productId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!inventory || inventory.quantity < item.quantity) {
          const product = productMap.get(item.productId)!;
          throw new UnprocessableEntityException(
            `Insufficient inventory for product "${product.name}"`,
          );
        }

        inventory.quantity -= item.quantity;
        await queryRunner.manager.save(Inventory, inventory);
      }

      let subtotal = 0;
      const saleItems: SaleItem[] = [];

      for (const item of items) {
        const product = productMap.get(item.productId)!;
        const unitPrice = Number(product.price);
        const itemSubtotal = Number((unitPrice * item.quantity).toFixed(2));
        subtotal = Number((subtotal + itemSubtotal).toFixed(2));

        const saleItem = queryRunner.manager.create(SaleItem, {
          productId: product.id,
          productName: product.name,
          quantity: item.quantity,
          unitPrice,
          subtotal: itemSubtotal,
        });
        saleItems.push(saleItem);
      }

      const saleNumber = `SALE-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`;

      const sale = queryRunner.manager.create(Sale, {
        merchantId,
        storeId,
        userId,
        saleNumber,
        subtotal,
        total: subtotal,
        status: SaleStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        items: saleItems,
      });

      const savedSale = await queryRunner.manager.save(Sale, sale);

      const payment = queryRunner.manager.create(Payment, {
        saleId: savedSale.id,
        provider: this.paymentsService.getProviderName(),
        transactionReference: null,
        amount: savedSale.total,
        status: PaymentStatus.PENDING,
        response: null,
      });

      const savedPayment = await queryRunner.manager.save(Payment, payment);

      await queryRunner.commitTransaction();
      return { sale: savedSale, payment: savedPayment };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async markSalePendingPayment(saleId: string): Promise<void> {
    await this.dataSource
      .getRepository(Sale)
      .update(saleId, { status: SaleStatus.PENDING_PAYMENT });
  }

  private async completeSaleTransaction(
    saleId: string,
    paymentId: string,
    transactionReference: string,
    rawResponse: Record<string, unknown>,
  ): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const sale = await queryRunner.manager.findOne(Sale, {
        where: { id: saleId },
        lock: { mode: 'pessimistic_write' },
      });
      const payment = await queryRunner.manager.findOne(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!sale || !payment) {
        throw new NotFoundException('Sale or payment record not found');
      }

      if (sale.status === SaleStatus.COMPLETED) {
        await queryRunner.commitTransaction();
        return;
      }

      payment.status = PaymentStatus.SUCCESS;
      payment.transactionReference = transactionReference;
      payment.response = rawResponse;
      await queryRunner.manager.save(Payment, payment);

      sale.status = SaleStatus.COMPLETED;
      sale.paymentStatus = PaymentStatus.SUCCESS;
      await queryRunner.manager.save(Sale, sale);

      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async failSaleAndRestoreInventoryTransaction(
    saleId: string,
    paymentId: string,
    storeId: string,
    transactionReference: string,
    rawResponse: Record<string, unknown>,
  ): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const sale = await queryRunner.manager.findOne(Sale, {
        where: { id: saleId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!sale) {
        throw new NotFoundException('Sale not found');
      }

      // Duplicate-execution guard: never restore inventory more than once
      if (sale.status === SaleStatus.FAILED) {
        await queryRunner.commitTransaction();
        return;
      }

      const saleItems = await queryRunner.manager.find(SaleItem, {
        where: { saleId },
      });

      // Restore inventory in deterministic productId order
      const sortedItems = [...saleItems].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );

      for (const item of sortedItems) {
        const inventory = await queryRunner.manager.findOne(Inventory, {
          where: { storeId, productId: item.productId },
          lock: { mode: 'pessimistic_write' },
        });

        if (inventory) {
          inventory.quantity += item.quantity;
          await queryRunner.manager.save(Inventory, inventory);
        }
      }

      const payment = await queryRunner.manager.findOne(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (payment) {
        payment.status = PaymentStatus.FAILED;
        payment.transactionReference = transactionReference;
        payment.response = rawResponse;
        await queryRunner.manager.save(Payment, payment);
      }

      sale.status = SaleStatus.FAILED;
      sale.paymentStatus = PaymentStatus.FAILED;
      await queryRunner.manager.save(Sale, sale);

      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request = require('supertest');
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Role } from '../src/common/enums/role.enum';
import {
  MerchantStatus,
  PaymentStatus,
  ProductStatus,
  SaleStatus,
  StoreStatus,
  UserStatus,
} from '../src/common/enums/status.enum';
import { IdempotencyRecord } from '../src/idempotency/entities/idempotency-record.entity';
import { Inventory } from '../src/inventory/entities/inventory.entity';
import { Merchant } from '../src/merchants/entities/merchant.entity';
import { Payment } from '../src/payments/entities/payment.entity';
import {
  PAYMENT_PROVIDER,
  PaymentProvider,
} from '../src/payments/interfaces/payment-provider.interface';
import { Product } from '../src/products/entities/product.entity';
import { SaleItem } from '../src/sales/entities/sale-item.entity';
import { Sale } from '../src/sales/entities/sale.entity';
import { Store } from '../src/stores/entities/store.entity';
import { UserStore } from '../src/users/entities/user-store.entity';
import { User } from '../src/users/entities/user.entity';

describe('Multi-Tenant POS Integration Tests (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let paymentOutcome: PaymentStatus.SUCCESS | PaymentStatus.FAILED =
    PaymentStatus.SUCCESS;
  let paymentCallsCount = 0;

  const mockPaymentProvider: PaymentProvider = {
    getProviderName: () => 'test_mock_provider',
    processPayment: async (req) => {
      paymentCallsCount += 1;
      return {
        status: paymentOutcome,
        transactionReference: `TEST-TXN-${paymentCallsCount}`,
        rawResponse: {
          saleId: req.saleId,
          outcome: paymentOutcome,
        },
      };
    },
  };

  let merchantA: Merchant;
  let merchantB: Merchant;
  let storeA1: Store;
  let storeA2: Store;
  let storeB1: Store;
  let productA1: Product;
  let productB1: Product;

  let tokenAdminA: string;
  let tokenManagerA: string;
  let tokenCashierA: string;
  let tokenAdminB: string;
  let tokenSuperAdmin: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PAYMENT_PROVIDER)
      .useValue(mockPaymentProvider)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();
    dataSource = moduleFixture.get(DataSource);
  });

  beforeEach(async () => {
    paymentOutcome = PaymentStatus.SUCCESS;
    paymentCallsCount = 0;

    const dbName = (dataSource.options as { database?: string }).database ?? '';
    if (!dbName.endsWith('_test')) {
      throw new Error(
        `Refusing destructive E2E cleanup on non-test database "${dbName}". Configure .env.test with a *_test database.`,
      );
    }

    // Clean test database in foreign-key safe order (TypeORM 0.3 disallows delete({}))
    const entitiesToClear = [
      IdempotencyRecord,
      Payment,
      SaleItem,
      Sale,
      Inventory,
      Product,
      UserStore,
      User,
      Store,
      Merchant,
    ];
    for (const entity of entitiesToClear) {
      await dataSource.getRepository(entity).createQueryBuilder().delete().execute();
    }

    const passwordHash = await bcrypt.hash('Password123!', 10);

    merchantA = await dataSource.getRepository(Merchant).save({
      name: 'Merchant A',
      email: 'merchant-a-test@swazei.local',
      status: MerchantStatus.ACTIVE,
    });

    merchantB = await dataSource.getRepository(Merchant).save({
      name: 'Merchant B',
      email: 'merchant-b-test@swazei.local',
      status: MerchantStatus.ACTIVE,
    });

    storeA1 = await dataSource.getRepository(Store).save({
      merchantId: merchantA.id,
      name: 'Store A1',
      status: StoreStatus.ACTIVE,
    });

    storeA2 = await dataSource.getRepository(Store).save({
      merchantId: merchantA.id,
      name: 'Store A2',
      status: StoreStatus.ACTIVE,
    });

    storeB1 = await dataSource.getRepository(Store).save({
      merchantId: merchantB.id,
      name: 'Store B1',
      status: StoreStatus.ACTIVE,
    });

    await dataSource.getRepository(User).save({
      merchantId: merchantA.id,
      name: 'Admin A',
      email: 'admin-a-test@swazei.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
    });

    const cashierA = await dataSource.getRepository(User).save({
      merchantId: merchantA.id,
      name: 'Cashier A',
      email: 'cashier-a-test@swazei.local',
      password: passwordHash,
      role: Role.CASHIER,
      status: UserStatus.ACTIVE,
    });

    await dataSource.getRepository(UserStore).save({
      userId: cashierA.id,
      storeId: storeA1.id,
    });

    const managerA = await dataSource.getRepository(User).save({
      merchantId: merchantA.id,
      name: 'Manager A',
      email: 'manager-a-test@swazei.local',
      password: passwordHash,
      role: Role.STORE_MANAGER,
      status: UserStatus.ACTIVE,
    });

    await dataSource.getRepository(UserStore).save({
      userId: managerA.id,
      storeId: storeA1.id,
    });

    await dataSource.getRepository(User).save({
      merchantId: null,
      name: 'Super Admin Test',
      email: 'superadmin-test@swazei.local',
      password: passwordHash,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
    });

    await dataSource.getRepository(User).save({
      merchantId: merchantB.id,
      name: 'Admin B',
      email: 'admin-b-test@swazei.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
    });

    productA1 = await dataSource.getRepository(Product).save({
      merchantId: merchantA.id,
      name: 'Espresso 1kg',
      sku: 'TEST-A-001',
      price: 25.0,
      status: ProductStatus.ACTIVE,
    });

    productB1 = await dataSource.getRepository(Product).save({
      merchantId: merchantB.id,
      name: 'Green Tea 250g',
      sku: 'TEST-B-001',
      price: 18.0,
      status: ProductStatus.ACTIVE,
    });

    await dataSource.getRepository(Inventory).save({
      storeId: storeA1.id,
      productId: productA1.id,
      quantity: 10,
    });

    await dataSource.getRepository(Inventory).save({
      storeId: storeB1.id,
      productId: productB1.id,
      quantity: 10,
    });

    tokenAdminA = await login('admin-a-test@swazei.local');
    tokenManagerA = await login('manager-a-test@swazei.local');
    tokenCashierA = await login('cashier-a-test@swazei.local');
    tokenAdminB = await login('admin-b-test@swazei.local');
    tokenSuperAdmin = await login('superadmin-test@swazei.local');
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'Password123!' })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  it('Test 1: Successful sale calculates price server-side, completes payment, and reduces inventory', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-sale-success-1')
      .send({ items: [{ productId: productA1.id, quantity: 3 }] })
      .expect(201);

    expect(res.body.data.status).toBe(SaleStatus.COMPLETED);
    expect(res.body.data.paymentStatus).toBe(PaymentStatus.SUCCESS);
    expect(res.body.data.total).toBe(75);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].unitPrice).toBe(25);

    const inv = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA1.id, productId: productA1.id });
    expect(inv.quantity).toBe(7);
  });

  it('Test 2: Failed payment marks sale and payment FAILED and restores inventory', async () => {
    paymentOutcome = PaymentStatus.FAILED;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-sale-fail-1')
      .send({ items: [{ productId: productA1.id, quantity: 4 }] })
      .expect(201);

    expect(res.body.data.status).toBe(SaleStatus.FAILED);
    expect(res.body.data.paymentStatus).toBe(PaymentStatus.FAILED);

    const inv = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA1.id, productId: productA1.id });
    expect(inv.quantity).toBe(10);
  });

  it('Test 3: Insufficient inventory rejects sale with 422 and leaves inventory unchanged', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-sale-insuff-1')
      .send({ items: [{ productId: productA1.id, quantity: 99 }] })
      .expect(422);

    const inv = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA1.id, productId: productA1.id });
    expect(inv.quantity).toBe(10);
    expect(paymentCallsCount).toBe(0);
  });

  it('Test 4: Cross-tenant and unauthorized store access are rejected', async () => {
    // Merchant A tries to read Merchant B product
    await request(app.getHttpServer())
      .get(`/api/v1/products/${productB1.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(404);

    // Merchant A tries to read Merchant B store inventory
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${storeB1.id}/inventory`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(404);

    // Merchant B creates a sale, Merchant A tries to read it
    const saleB = await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeB1.id}/sales`)
      .set('Authorization', `Bearer ${tokenAdminB}`)
      .set('Idempotency-Key', 'e2e-sale-b-1')
      .send({ items: [{ productId: productB1.id, quantity: 1 }] })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/stores/${storeB1.id}/sales/${saleB.body.data.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(404);

    // Cashier A (assigned only to Store A1) tries to access Store A2
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${storeA2.id}/inventory`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .expect(403);
  });

  it('Test 5: Duplicate Idempotency-Key returns original response without duplicate sale or payment', async () => {
    const first = await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-dup-key-1')
      .send({ items: [{ productId: productA1.id, quantity: 2 }] })
      .expect(201);

    const second = await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-dup-key-1')
      .send({ items: [{ productId: productA1.id, quantity: 2 }] })
      .expect(201);

    expect(second.body.data.id).toBe(first.body.data.id);
    expect(paymentCallsCount).toBe(1);

    // Same key with different payload -> 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA1.id}/sales`)
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .set('Idempotency-Key', 'e2e-dup-key-1')
      .send({ items: [{ productId: productA1.id, quantity: 5 }] })
      .expect(409);
  });

  it('Bonus: Concurrent sales against limited stock cannot oversell', async () => {
    // Set stock to 5
    await dataSource
      .getRepository(Inventory)
      .update({ storeId: storeA1.id, productId: productA1.id }, { quantity: 5 });

    const [res1, res2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/stores/${storeA1.id}/sales`)
        .set('Authorization', `Bearer ${tokenCashierA}`)
        .set('Idempotency-Key', 'e2e-concurrent-1')
        .send({ items: [{ productId: productA1.id, quantity: 3 }] }),
      request(app.getHttpServer())
        .post(`/api/v1/stores/${storeA1.id}/sales`)
        .set('Authorization', `Bearer ${tokenCashierA}`)
        .set('Idempotency-Key', 'e2e-concurrent-2')
        .send({ items: [{ productId: productA1.id, quantity: 3 }] }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 422]);

    const inv = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA1.id, productId: productA1.id });
    expect(inv.quantity).toBe(2);
  });

  it('Store CRUD & Multi-Store Inventory: supports Store CRUD, tenant isolation, inactive store rules, and independent inventory across stores', async () => {
    // Merchant Admin A creates Store A3
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/stores')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Store A3', address: 'Mall Road' })
      .expect(201);
    const storeA3Id = createRes.body.data.id as string;

    // Cashier cannot create or update stores
    await request(app.getHttpServer())
      .post('/api/v1/stores')
      .set('Authorization', `Bearer ${tokenCashierA}`)
      .send({ name: 'Unauthorized Store' })
      .expect(403);

    // Merchant Admin A cannot view or update Merchant B's store
    await request(app.getHttpServer())
      .get(`/api/v1/stores/${storeB1.id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(404);

    // Same merchant product has independent inventory in Store A1 (10) and Store A3 (25)
    await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA3Id}/inventory`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ productId: productA1.id, quantity: 25 })
      .expect(201);

    const invA1 = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA1.id, productId: productA1.id });
    const invA3 = await dataSource
      .getRepository(Inventory)
      .findOneByOrFail({ storeId: storeA3Id, productId: productA1.id });
    expect(invA1.quantity).toBe(10);
    expect(invA3.quantity).toBe(25);

    // Deactivate Store A3 -> rejects new sales, keeps sales history readable
    await request(app.getHttpServer())
      .patch(`/api/v1/stores/${storeA3Id}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ status: StoreStatus.INACTIVE })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/stores/${storeA3Id}/sales`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .set('Idempotency-Key', 'e2e-inactive-store-sale')
      .send({ items: [{ productId: productA1.id, quantity: 1 }] })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/stores/${storeA3Id}/sales`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(200);
  });

  it('Store RBAC & Isolation: MERCHANT_ADMIN cannot spoof merchantId, STORE_MANAGER cannot create stores, and SUPER_ADMIN can create for valid merchantId', async () => {
    // MERCHANT_ADMIN attempts POST /api/v1/stores with another merchant's merchantId -> 403
    await request(app.getHttpServer())
      .post('/api/v1/stores')
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ name: 'Spoofed Store', merchantId: merchantB.id })
      .expect(403);

    // STORE_MANAGER attempts POST /api/v1/stores -> 403
    await request(app.getHttpServer())
      .post('/api/v1/stores')
      .set('Authorization', `Bearer ${tokenManagerA}`)
      .send({ name: 'Manager Store' })
      .expect(403);

    // SUPER_ADMIN creates a store by providing a valid existing merchantId -> 201
    const superRes = await request(app.getHttpServer())
      .post('/api/v1/stores')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({ name: 'Beta Express Store', merchantId: merchantB.id })
      .expect(201);

    expect(superRes.body.data.merchantId).toBe(merchantB.id);
    expect(superRes.body.data.name).toBe('Beta Express Store');
  });
});

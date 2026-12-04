import * as bcrypt from 'bcrypt';
import { Role } from '../../common/enums/role.enum';
import {
  MerchantStatus,
  ProductStatus,
  StoreStatus,
  UserStatus,
} from '../../common/enums/status.enum';
import { Inventory } from '../../inventory/entities/inventory.entity';
import { Merchant } from '../../merchants/entities/merchant.entity';
import { Product } from '../../products/entities/product.entity';
import { Store } from '../../stores/entities/store.entity';
import { UserStore } from '../../users/entities/user-store.entity';
import { User } from '../../users/entities/user.entity';
import { AppDataSource } from '../data-source';

async function seed(): Promise<void> {
  await AppDataSource.initialize();

  try {
    const merchantRepo = AppDataSource.getRepository(Merchant);
    const storeRepo = AppDataSource.getRepository(Store);
    const userRepo = AppDataSource.getRepository(User);
    const userStoreRepo = AppDataSource.getRepository(UserStore);
    const productRepo = AppDataSource.getRepository(Product);
    const inventoryRepo = AppDataSource.getRepository(Inventory);

    const passwordHash = await bcrypt.hash('Password123!', 10);

    // Super Admin
    await upsertUser(userRepo, {
      merchantId: null,
      name: 'Platform Super Admin',
      email: 'superadmin@swazei-pos.local',
      password: passwordHash,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
    });

    // Merchant A
    const merchantA = await upsertMerchant(merchantRepo, {
      name: 'Alpha Retail Pvt Ltd',
      email: 'merchant-a@swazei-pos.local',
      status: MerchantStatus.ACTIVE,
    });

    const storeA1 = await upsertStore(storeRepo, {
      merchantId: merchantA.id,
      name: 'Alpha Flagship Store (A1)',
      address: '100 MG Road, Bengaluru',
      status: StoreStatus.ACTIVE,
    });

    const storeA2 = await upsertStore(storeRepo, {
      merchantId: merchantA.id,
      name: 'Alpha Express Kiosk (A2)',
      address: '22 Indiranagar 100ft Road, Bengaluru',
      status: StoreStatus.ACTIVE,
    });

    await upsertUser(userRepo, {
      merchantId: merchantA.id,
      name: 'Alpha Merchant Admin',
      email: 'admin.a@swazei-pos.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
    });

    const managerA = await upsertUser(userRepo, {
      merchantId: merchantA.id,
      name: 'Alpha Store Manager',
      email: 'manager.a@swazei-pos.local',
      password: passwordHash,
      role: Role.STORE_MANAGER,
      status: UserStatus.ACTIVE,
    });

    const cashierA = await upsertUser(userRepo, {
      merchantId: merchantA.id,
      name: 'Alpha Cashier',
      email: 'cashier.a@swazei-pos.local',
      password: passwordHash,
      role: Role.CASHIER,
      status: UserStatus.ACTIVE,
    });

    await upsertUserStore(userStoreRepo, managerA.id, storeA1.id);
    await upsertUserStore(userStoreRepo, managerA.id, storeA2.id);
    await upsertUserStore(userStoreRepo, cashierA.id, storeA1.id);

    const productA1 = await upsertProduct(productRepo, {
      merchantId: merchantA.id,
      name: 'Arabica Espresso Beans 1kg',
      sku: 'ALPHA-COF-001',
      description: 'Single-origin dark roast coffee beans',
      price: 25.0,
      status: ProductStatus.ACTIVE,
    });

    const productA2 = await upsertProduct(productRepo, {
      merchantId: merchantA.id,
      name: 'Ceramic Pour-Over Mug',
      sku: 'ALPHA-MUG-002',
      description: 'Handcrafted 350ml ceramic mug',
      price: 12.5,
      status: ProductStatus.ACTIVE,
    });

    const productA3 = await upsertProduct(productRepo, {
      merchantId: merchantA.id,
      name: 'Cold Brew Concentrate 500ml',
      sku: 'ALPHA-CBW-003',
      description: '18-hour steeped cold brew concentrate',
      price: 9.75,
      status: ProductStatus.ACTIVE,
    });

    await upsertInventory(inventoryRepo, storeA1.id, productA1.id, 50);
    await upsertInventory(inventoryRepo, storeA1.id, productA2.id, 30);
    await upsertInventory(inventoryRepo, storeA1.id, productA3.id, 40);
    await upsertInventory(inventoryRepo, storeA2.id, productA1.id, 20);
    await upsertInventory(inventoryRepo, storeA2.id, productA2.id, 15);

    // Merchant B
    const merchantB = await upsertMerchant(merchantRepo, {
      name: 'Beta Mart India',
      email: 'merchant-b@swazei-pos.local',
      status: MerchantStatus.ACTIVE,
    });

    const storeB1 = await upsertStore(storeRepo, {
      merchantId: merchantB.id,
      name: 'Beta Central Store (B1)',
      address: '45 Linking Road, Mumbai',
      status: StoreStatus.ACTIVE,
    });

    await upsertUser(userRepo, {
      merchantId: merchantB.id,
      name: 'Beta Merchant Admin',
      email: 'admin.b@swazei-pos.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
    });

    const cashierB = await upsertUser(userRepo, {
      merchantId: merchantB.id,
      name: 'Beta Cashier',
      email: 'cashier.b@swazei-pos.local',
      password: passwordHash,
      role: Role.CASHIER,
      status: UserStatus.ACTIVE,
    });

    await upsertUserStore(userStoreRepo, cashierB.id, storeB1.id);

    const productB1 = await upsertProduct(productRepo, {
      merchantId: merchantB.id,
      name: 'Organic Green Tea 250g',
      sku: 'BETA-TEA-001',
      description: 'Darjeeling first flush green tea',
      price: 18.0,
      status: ProductStatus.ACTIVE,
    });

    await upsertInventory(inventoryRepo, storeB1.id, productB1.id, 60);

    console.log('Seed completed successfully.');
  } finally {
    await AppDataSource.destroy();
  }
}

async function upsertMerchant(
  repo: ReturnType<typeof AppDataSource.getRepository<Merchant>>,
  data: Partial<Merchant>,
): Promise<Merchant> {
  const existing = await repo.findOne({ where: { email: data.email } });
  if (existing) return existing;
  return repo.save(repo.create(data));
}

async function upsertStore(
  repo: ReturnType<typeof AppDataSource.getRepository<Store>>,
  data: Partial<Store>,
): Promise<Store> {
  const existing = await repo.findOne({
    where: { merchantId: data.merchantId, name: data.name },
  });
  if (existing) return existing;
  return repo.save(repo.create(data));
}

async function upsertUser(
  repo: ReturnType<typeof AppDataSource.getRepository<User>>,
  data: Partial<User>,
): Promise<User> {
  const existing = await repo.findOne({ where: { email: data.email } });
  if (existing) return existing;
  return repo.save(repo.create(data));
}

async function upsertUserStore(
  repo: ReturnType<typeof AppDataSource.getRepository<UserStore>>,
  userId: string,
  storeId: string,
): Promise<UserStore> {
  const existing = await repo.findOne({ where: { userId, storeId } });
  if (existing) return existing;
  return repo.save(repo.create({ userId, storeId }));
}

async function upsertProduct(
  repo: ReturnType<typeof AppDataSource.getRepository<Product>>,
  data: Partial<Product>,
): Promise<Product> {
  const existing = await repo.findOne({
    where: { merchantId: data.merchantId, sku: data.sku },
  });
  if (existing) return existing;
  return repo.save(repo.create(data));
}

async function upsertInventory(
  repo: ReturnType<typeof AppDataSource.getRepository<Inventory>>,
  storeId: string,
  productId: string,
  quantity: number,
): Promise<Inventory> {
  const existing = await repo.findOne({ where: { storeId, productId } });
  if (existing) return existing;
  return repo.save(repo.create({ storeId, productId, quantity }));
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

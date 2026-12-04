import * as dotenv from 'dotenv';
import * as fs from 'fs';
import { DataSource, DataSourceOptions } from 'typeorm';

const envFile =
  process.env.NODE_ENV === 'test' && fs.existsSync('.env.test')
    ? '.env.test'
    : '.env';
dotenv.config({ path: envFile });
import { IdempotencyRecord } from '../idempotency/entities/idempotency-record.entity';
import { Inventory } from '../inventory/entities/inventory.entity';
import { Merchant } from '../merchants/entities/merchant.entity';
import { Payment } from '../payments/entities/payment.entity';
import { Product } from '../products/entities/product.entity';
import { SaleItem } from '../sales/entities/sale-item.entity';
import { Sale } from '../sales/entities/sale.entity';
import { Store } from '../stores/entities/store.entity';
import { UserStore } from '../users/entities/user-store.entity';
import { User } from '../users/entities/user.entity';

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
  username: process.env.DATABASE_USERNAME ?? 'postgres',
  password: process.env.DATABASE_PASSWORD ?? '',
  database: process.env.DATABASE_NAME ?? 'swazei_pos',
  entities: [
    Merchant,
    Store,
    User,
    UserStore,
    Product,
    Inventory,
    Sale,
    SaleItem,
    Payment,
    IdempotencyRecord,
  ],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: false,
};

export const AppDataSource = new DataSource(dataSourceOptions);

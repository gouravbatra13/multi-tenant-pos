import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { validateEnv } from './config/env.validation';
import { IdempotencyRecord } from './idempotency/entities/idempotency-record.entity';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { Inventory } from './inventory/entities/inventory.entity';
import { InventoryModule } from './inventory/inventory.module';
import { Merchant } from './merchants/entities/merchant.entity';
import { MerchantsModule } from './merchants/merchants.module';
import { Payment } from './payments/entities/payment.entity';
import { PaymentsModule } from './payments/payments.module';
import { Product } from './products/entities/product.entity';
import { ProductsModule } from './products/products.module';
import { SaleItem } from './sales/entities/sale-item.entity';
import { Sale } from './sales/entities/sale.entity';
import { SalesModule } from './sales/sales.module';
import { Store } from './stores/entities/store.entity';
import { StoresModule } from './stores/stores.module';
import { UserStore } from './users/entities/user-store.entity';
import { User } from './users/entities/user.entity';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : '.env',
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.getOrThrow<string>('DATABASE_HOST'),
        port: configService.getOrThrow<number>('DATABASE_PORT'),
        username: configService.getOrThrow<string>('DATABASE_USERNAME'),
        password: configService.get<string>('DATABASE_PASSWORD') ?? '',
        database: configService.getOrThrow<string>('DATABASE_NAME'),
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
        synchronize: false,
        logging: configService.get<string>('NODE_ENV') === 'development',
      }),
    }),
    CacheModule,
    AuthModule,
    UsersModule,
    MerchantsModule,
    StoresModule,
    ProductsModule,
    InventoryModule,
    PaymentsModule,
    IdempotencyModule,
    SalesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
  ],
})
export class AppModule { }

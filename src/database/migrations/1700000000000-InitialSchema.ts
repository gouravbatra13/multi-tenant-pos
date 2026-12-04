import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);

    await queryRunner.query(
      `CREATE TYPE "merchants_status_enum" AS ENUM('ACTIVE', 'INACTIVE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "stores_status_enum" AS ENUM('ACTIVE', 'INACTIVE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "users_role_enum" AS ENUM('SUPER_ADMIN', 'MERCHANT_ADMIN', 'STORE_MANAGER', 'CASHIER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "users_status_enum" AS ENUM('ACTIVE', 'INACTIVE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "products_status_enum" AS ENUM('ACTIVE', 'INACTIVE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "sales_status_enum" AS ENUM('PENDING', 'PENDING_PAYMENT', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "sales_payment_status_enum" AS ENUM('PENDING', 'SUCCESS', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "payments_status_enum" AS ENUM('PENDING', 'SUCCESS', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "idempotency_records_status_enum" AS ENUM('IN_PROGRESS', 'COMPLETED', 'FAILED')`,
    );

    await queryRunner.query(`
      CREATE TABLE "merchants" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "email" character varying(255) NOT NULL,
        "status" "merchants_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_merchants_email" UNIQUE ("email"),
        CONSTRAINT "PK_merchants_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "stores" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "merchant_id" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "address" character varying(500),
        "status" "stores_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_stores_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_stores_merchant" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_stores_merchant_id" ON "stores" ("merchant_id")`);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "merchant_id" uuid,
        "name" character varying(255) NOT NULL,
        "email" character varying(255) NOT NULL,
        "password" character varying(255) NOT NULL,
        "role" "users_role_enum" NOT NULL,
        "status" "users_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_users_merchant" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_users_merchant_id" ON "users" ("merchant_id")`);

    await queryRunner.query(`
      CREATE TABLE "user_stores" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "store_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_user_stores_user_store" UNIQUE ("user_id", "store_id"),
        CONSTRAINT "PK_user_stores_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_user_stores_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_user_stores_store" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_user_stores_user_id" ON "user_stores" ("user_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_user_stores_store_id" ON "user_stores" ("store_id")`);

    await queryRunner.query(`
      CREATE TABLE "products" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "merchant_id" uuid NOT NULL,
        "name" character varying(255) NOT NULL,
        "sku" character varying(100) NOT NULL,
        "description" text,
        "price" numeric(12,2) NOT NULL,
        "status" "products_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_products_merchant_sku" UNIQUE ("merchant_id", "sku"),
        CONSTRAINT "CHK_products_price_non_negative" CHECK ("price" >= 0),
        CONSTRAINT "PK_products_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_products_merchant" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_products_merchant_id" ON "products" ("merchant_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_products_merchant_status" ON "products" ("merchant_id", "status")`);

    await queryRunner.query(`
      CREATE TABLE "inventories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "store_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "quantity" integer NOT NULL DEFAULT 0,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_inventories_store_product" UNIQUE ("store_id", "product_id"),
        CONSTRAINT "CHK_inventories_quantity_non_negative" CHECK ("quantity" >= 0),
        CONSTRAINT "PK_inventories_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_inventories_store" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_inventories_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_inventories_store_id" ON "inventories" ("store_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_inventories_product_id" ON "inventories" ("product_id")`);

    await queryRunner.query(`
      CREATE TABLE "sales" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "merchant_id" uuid NOT NULL,
        "store_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "sale_number" character varying(100) NOT NULL,
        "subtotal" numeric(12,2) NOT NULL,
        "total" numeric(12,2) NOT NULL,
        "status" "sales_status_enum" NOT NULL DEFAULT 'PENDING',
        "payment_status" "sales_payment_status_enum" NOT NULL DEFAULT 'PENDING',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_sales_merchant_sale_number" UNIQUE ("merchant_id", "sale_number"),
        CONSTRAINT "CHK_sales_subtotal_non_negative" CHECK ("subtotal" >= 0),
        CONSTRAINT "CHK_sales_total_non_negative" CHECK ("total" >= 0),
        CONSTRAINT "PK_sales_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_sales_merchant" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_sales_store" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_sales_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_sales_merchant_store_created" ON "sales" ("merchant_id", "store_id", "created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_sales_status" ON "sales" ("status")`);
    await queryRunner.query(`CREATE INDEX "IDX_sales_payment_status" ON "sales" ("payment_status")`);

    await queryRunner.query(`
      CREATE TABLE "sale_items" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "sale_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "product_name" character varying(255) NOT NULL,
        "quantity" integer NOT NULL,
        "unit_price" numeric(12,2) NOT NULL,
        "subtotal" numeric(12,2) NOT NULL,
        CONSTRAINT "CHK_sale_items_quantity_positive" CHECK ("quantity" > 0),
        CONSTRAINT "CHK_sale_items_unit_price_non_negative" CHECK ("unit_price" >= 0),
        CONSTRAINT "CHK_sale_items_subtotal_non_negative" CHECK ("subtotal" >= 0),
        CONSTRAINT "PK_sale_items_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_sale_items_sale" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_sale_items_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_sale_items_sale_id" ON "sale_items" ("sale_id")`);

    await queryRunner.query(`
      CREATE TABLE "payments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "sale_id" uuid NOT NULL,
        "provider" character varying(100) NOT NULL,
        "transaction_reference" character varying(255),
        "amount" numeric(12,2) NOT NULL,
        "status" "payments_status_enum" NOT NULL DEFAULT 'PENDING',
        "response" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_payments_amount_non_negative" CHECK ("amount" >= 0),
        CONSTRAINT "PK_payments_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_payments_sale" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_payments_sale_id" ON "payments" ("sale_id")`);

    await queryRunner.query(`
      CREATE TABLE "idempotency_records" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "merchant_id" uuid NOT NULL,
        "store_id" uuid NOT NULL,
        "idempotency_key" character varying(255) NOT NULL,
        "request_hash" character varying(64) NOT NULL,
        "response" jsonb,
        "status" "idempotency_records_status_enum" NOT NULL DEFAULT 'IN_PROGRESS',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_idempotency_merchant_store_key" UNIQUE ("merchant_id", "store_id", "idempotency_key"),
        CONSTRAINT "PK_idempotency_records_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_idempotency_merchant" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_idempotency_store" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_idempotency_merchant_store" ON "idempotency_records" ("merchant_id", "store_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "idempotency_records"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payments"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sale_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "sales"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "inventories"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "products"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_stores"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "stores"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "merchants"`);

    await queryRunner.query(`DROP TYPE IF EXISTS "idempotency_records_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payments_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "sales_payment_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "sales_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "products_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_role_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "stores_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "merchants_status_enum"`);
  }
}

## Multi-Tenant POS Sales & Inventory Management System
Backend API for a multi-tenant Point-of-Sale (POS) system built with NestJS, TypeScript, PostgreSQL, TypeORM, and Redis.
Overview
The application supports multiple independent retail merchants, each operating one or more physical stores. It handles product catalogs, store-level stock tracking, multi-item checkout with server-side pricing, mock payment processing, idempotent sale requests, and store inventory caching.

# Core capabilities:
- Merchant-scoped product catalog and SKU uniqueness.
- Store-scoped inventory with non-negative stock enforcement.
- Multi-item POS checkout with PostgreSQL row-level locking (SELECT ... FOR UPDATE).
- Two-phase payment lifecycle with automatic inventory restoration on payment failure.
- Idempotent sale creation via Idempotency-Key headers and SHA-256 payload hashing.
- Custom JWT authentication and role/store-based authorization without Passport.
- Tenant-aware Redis caching for store inventory listings with graceful fallback when Redis is unavailable.

# Technology Stack
- Runtime & Framework: Node.js, NestJS 11, TypeScript 5 (strict: true)
- Database & ORM: PostgreSQL 16, TypeORM 0.3 (pg)
- Caching: Redis 7 (ioredis)
- Auth & Security: @nestjs/jwt, bcrypt
- Validation & Docs: class-validator, class-transformer, @nestjs/swagger
- Testing & Linting: Jest, Supertest, oxlint, Prettier

# Project Architecture
The project is structured as a modular NestJS monolith using Controller → Service → Repository separation:
- Controllers parse route parameters, query DTOs, and request bodies, apply @Roles() and StoreAccessGuard, and delegate to services.
- Services enforce business rules, manage DataSource.createQueryRunner() transactions, coordinate PaymentsService / IdempotencyService, and trigger CacheService invalidation.
- Repositories encapsulate TypeORM queries scoped explicitly by merchantId and storeId.
- Global Pipeline: ValidationPipe (whitelist, forbidNonWhitelisted, transform) in src/main.ts, paired with global JwtAuthGuard, RolesGuard, ResponseInterceptor, and HttpExceptionFilter in src/app.module.ts.

# Project Structure
src/
├── auth/                    # Login, profile endpoint, JWT token issuance
├── cache/                   # Redis CacheService with tenant-scoped key helpers and fallback
├── common/
│   ├── decorators/          # @Roles, @CurrentUser, @Public
│   ├── dto/                 # PaginationQueryDto, PaginationMetaDto, ApiErrorResponseDto
│   ├── enums/               # Role and entity/transaction status enums
│   ├── filters/             # HttpExceptionFilter (consistent error responses)
│   ├── guards/              # JwtAuthGuard, RolesGuard, StoreAccessGuard
│   ├── interceptors/        # ResponseInterceptor ({ success, data, meta? })
│   ├── interfaces/          # JwtPayload, AuthenticatedUser
│   └── transformers/        # ColumnNumericTransformer for PostgreSQL numeric(12,2)
├── config/                  # Startup environment validation (env.validation.ts)
├── database/
│   ├── migrations/          # InitialSchema migration (up/down)
│   ├── seeds/               # Idempotent development seed script (seed.ts)
│   └── data-source.ts       # TypeORM CLI DataSource (loads .env or .env.test)
├── idempotency/             # IdempotencyRecord entity and atomic IdempotencyService
├── inventory/               # Store inventory CRUD, pessimistic locking, cached listing
├── merchants/               # Merchant entity and service
├── payments/                # Payment entity, PaymentProvider interface, MockPaymentProvider
├── products/                # Merchant product CRUD, search, pagination, soft deactivation
├── sales/                   # Sale/SaleItem entities, checkout lifecycle, sales queries
├── stores/                  # Store entity and service
├── users/                   # User/UserStore entities and store assignment logic
├── app.module.ts
└── main.ts
test/
├── jest-e2e.json
├── setup-e2e.ts             # Forces NODE_ENV=test for E2E runs
└── pos.e2e-spec.ts          # PostgreSQL-backed E2E tests
postman/
└── Swazei-POS.postman_collection.json

# Database Design
All tables use UUID primary keys, timestamptz timestamps, foreign keys, and database-level constraints defined in src/database/migrations/1700000000000-InitialSchema.ts:
- merchants: Top-level tenant (email unique).
- stores: Belongs to a merchant (merchant_id FK, indexed).
- users: Belongs to a merchant (merchant_id nullable only for SUPER_ADMIN; email unique; password marked select: false).
- user_stores: Maps users to assigned stores (UNIQUE (user_id, store_id)).
- products: Belongs to a merchant (UNIQUE (merchant_id, sku), price numeric(12,2), CHECK (price >= 0)).
- inventories: Store-specific stock (UNIQUE (store_id, product_id), CHECK (quantity >= 0)).
- sales: Belongs to merchant, store, and user (UNIQUE (merchant_id, sale_number), subtotal/`total numeric(12,2)`, non-negative checks, composite index on (merchant_id, store_id, created_at)).
- sale_items: Snapshots product_name and unit_price at purchase time (CHECK (quantity > 0)), keeping historical sales accurate if a product is later updated or deactivated.
- payments: Tracks provider, transaction_reference, amount, status, and jsonb response per sale.
- idempotency_records: Tracks request_hash, status (IN_PROGRESS, COMPLETED, FAILED), and cached jsonb response (UNIQUE (merchant_id, store_id, idempotency_key)).

# Multi-Tenant Implementation
- Merchant Isolation: Every non-super-admin JWT carries merchantId. ProductsService, InventoryService, and SalesRepository scope queries by merchantId derived from the authenticated user or validated store, never trusting client-supplied merchantId or userId.
- Store-Level Authorization: StoreAccessGuard validates the :storeId UUID parameter and checks store ownership:
  - Cross-tenant :storeId requests return 404 Not Found so callers cannot enumerate another merchant's store UUIDs.
  - MERCHANT_ADMIN can access all active stores belonging to their merchant.
  - STORE_MANAGER and CASHIER are restricted to stores present in user_stores (403 Forbidden if unassigned).
- User-Store Validation: UsersService.assignUserToStore() rejects assignments where the user and store belong to different merchants (400 Bad Request).

# Authentication and Authorization
- JWT without Passport: AuthService.login() verifies passwords with bcrypt.compare and signs JWTs via @nestjs/jwt. JwtAuthGuard verifies Bearer tokens on all routes unless marked @Public(), reloads the active user and userStores, and rejects inactive users or inactive merchants with 401 Unauthorized.
- Roles (Role enum):
  - SUPER_ADMIN: Platform-level role (merchantId: null).
  - MERCHANT_ADMIN: Full product CRUD, store inventory management, and store sales access for their merchant.
  - STORE_MANAGER: View products; manage inventory and view/create sales for assigned stores.
  - CASHIER: View products and store inventory; create and view sales for assigned stores.

# Core Features
- Product Management: Create, paginate, search (name/`sku`), filter (status), update, and soft-deactivate (DELETE sets status = INACTIVE). Products are defined once at the merchant level (never per store); duplicate SKUs within a merchant return 409 Conflict. Deactivation preserves historical sale references. Do not assume a deactivated product can be reactivated unless the current UpdateProductDto and service explicitly allow changing status back to ACTIVE.
- Store Management: MERCHANT_ADMIN can create, list, inspect, update, and activate/deactivate stores under their own merchant (client-supplied merchantId is rejected). SUPER_ADMIN can manage stores across merchants. Inactive stores reject new inventory mutations and sales while keeping existing sales history readable.
- Store Inventory: Initialize stock (POST), list store inventory with product details (GET), inspect single product stock (GET), and update absolute quantity or relative adjustment (PATCH) inside a pessimistic_write transaction. Negative resulting stock returns 422 Unprocessable Entity.
- Sales Processing: POST /api/v1/stores/:storeId/sales merges duplicate product IDs in the payload, locks inventory rows, validates active products and stock, calculates unitPrice, subtotal, and total from database prices, and persists Sale, SaleItem, and Payment records.
- Mock Payment Integration: SalesService depends on PaymentsService and the PAYMENT_PROVIDER injection token (MockPaymentProvider by default, controlled via MOCK_PAYMENT_DEFAULT_STATUS=SUCCESS|FAILED). PaymentsService also checks whether a Payment is already SUCCESS before invoking the provider.
- Idempotency: Sale creation requires an Idempotency-Key header. IdempotencyService hashes the normalized payload (storeId + sorted items) with SHA-256 and inserts an IN_PROGRESS record protected by UQ_idempotency_merchant_store_key. Reusing a key with a different payload returns 409 Conflict; reusing a key while IN_PROGRESS returns 409 Conflict; reusing a key after completion returns the stored response without creating a second sale or payment.

# Transaction and Concurrency Handling
Sale creation avoids holding database locks open while waiting on external payment I/O by splitting work into short transactions:
1. Transaction 1 (Reserve Stock): SalesService.reserveInventoryAndCreateSale() sorts requested productId values lexicographically and acquires pessimistic_write locks (SELECT ... FOR UPDATE) in deterministic order to prevent deadlocks. If all items have sufficient stock, it deducts inventory and inserts a PENDING Sale, SaleItem snapshots, and a PENDING Payment, then commits.
2. External Payment Call: Sale transitions to PENDING_PAYMENT, and PaymentsService.processPayment() executes outside any open database transaction.
3. Transaction 2 (Finalize):
   - On SUCCESS: Locks Sale and Payment and marks them COMPLETED / SUCCESS.
   - On FAILED: Locks Sale, verifies sale.status !== SaleStatus.FAILED (duplicate-execution guard), locks Inventory rows in sorted productId order, restores reserved quantities, and marks both Sale and Payment as FAILED.
   - On provider exception/timeout: Leaves the sale in PENDING_PAYMENT and does not automatically release inventory, avoiding premature stock restoration for uncertain payment outcomes.

# Redis Caching
- Cached Operation: InventoryService.findAll() (GET /api/v1/stores/:storeId/inventory) caches paginated store inventory + product responses.
- Key Format: pos:merchant:<merchantId>:store:<storeId>:inventory:p=<page>:l=<limit>:s=<search>:st=<status>, preventing cross-tenant cache leakage.
- TTL & Invalidation: Keys expire after CACHE_TTL_SECONDS (default 300). Product mutations invalidate pos:merchant:<merchantId>:store:*:inventory*; inventory updates and sale reservations/restorations invalidate pos:merchant:<merchantId>:store:<storeId>:inventory*.
- Fallback: CacheService uses enableOfflineQueue: false and wraps Redis operations in try/catch. If Redis is down, it logs a warning and falls back directly to PostgreSQL without failing sales or inventory operations.

# API Endpoints
Global prefix: /api/v1
Method	Endpoint	Auth	Allowed Roles	Description
GET	/api/v1	Public	-	Health check
POST	/api/v1/auth/login	Public	-	Authenticate and issue JWT
GET	/api/v1/auth/me	Bearer	Any authenticated	Current user profile, storeIds, and stores
POST	/api/v1/stores	Bearer	SUPER_ADMIN, MERCHANT_ADMIN	Create a store
GET	/api/v1/stores	Bearer	SUPER_ADMIN, MERCHANT_ADMIN, STORE_MANAGER, CASHIER	List accessible active stores
GET	/api/v1/stores/:id	Bearer	SUPER_ADMIN, MERCHANT_ADMIN, STORE_MANAGER, CASHIER	Get store details
PATCH	/api/v1/stores/:id	Bearer	SUPER_ADMIN, MERCHANT_ADMIN	Update or activate/deactivate store
POST	/api/v1/products	Bearer	MERCHANT_ADMIN	Create merchant product
GET	/api/v1/products	Bearer	MERCHANT_ADMIN, STORE_MANAGER, CASHIER	Paginated product search/filter
GET	/api/v1/products/:id	Bearer	MERCHANT_ADMIN, STORE_MANAGER, CASHIER	Get product details
PATCH	/api/v1/products/:id	Bearer	MERCHANT_ADMIN	Update product
DELETE	/api/v1/products/:id	Bearer	MERCHANT_ADMIN	Soft-deactivate product (INACTIVE)
POST	/api/v1/stores/:storeId/inventory	Bearer	MERCHANT_ADMIN, STORE_MANAGER	Initialize store inventory
GET	/api/v1/stores/:storeId/inventory	Bearer	MERCHANT_ADMIN, STORE_MANAGER, CASHIER	List store inventory (cached)
GET	/api/v1/stores/:storeId/inventory/:productId	Bearer	MERCHANT_ADMIN, STORE_MANAGER, CASHIER	Get product stock in store
PATCH	/api/v1/stores/:storeId/inventory/:productId	Bearer	MERCHANT_ADMIN, STORE_MANAGER	Set quantity or apply adjustment
POST	/api/v1/stores/:storeId/sales	Bearer	CASHIER, STORE_MANAGER, MERCHANT_ADMIN	Create sale (Idempotency-Key required)
GET	/api/v1/stores/:storeId/sales	Bearer	CASHIER, STORE_MANAGER, MERCHANT_ADMIN	Filter/paginate store sales
GET	/api/v1/stores/:storeId/sales/:saleId	Bearer	CASHIER, STORE_MANAGER, MERCHANT_ADMIN	Get sale with items and payments


# Product-to-Inventory Workflow
Products belong to a merchant, while inventory belongs to an individual store. A product is not directly assigned to a store by the product-create API. Create the product first, then initialize its inventory separately for each store.
1. Create a product using POST /api/v1/products.
2. Copy the product's actual id from the API response.
3. Initialize stock for a store using POST /api/v1/stores/:storeId/inventory.
4. To stock the same product in another store, call the inventory API again with that store's storeId and the same productId.
Initialize inventory (POST /api/v1/stores/:storeId/inventory)
POST /api/v1/stores/<store-uuid>/inventory
Authorization: Bearer <jwt-token>
Content-Type: application/json
{
  "productId": "<actual-product-uuid-from-create-product-response>",
  "quantity": 50
}
storeId in the URL identifies the store. productId in the body identifies the existing product. Both must be valid UUIDs. The product must belong to the authenticated merchant. Use the product's returned id, not its name or SKU.

List inventory (GET /api/v1/stores/:storeId/inventory)

Returns the inventory entries for that store, including product details. The same product can have different quantities in different stores.

Update inventory (PATCH /api/v1/stores/:storeId/inventory/:productId)

Set the final stock quantity:
{
  "quantity": 35
}
Or adjust the current quantity:
{
  "adjustment": -5
}
Send exactly one of quantity or adjustment, not both. quantity sets the final stock level; adjustment adds to or subtracts from the current stock. An adjustment that would make stock negative is rejected.
Example Requests & Responses
Login (POST /api/v1/auth/login)
{
  "email": "cashier.a@swazei-pos.local",
  "password": "Password123!"
}
Response (200 OK):
{
  "success": true,
  "data": {
    "accessToken": "<jwt-token>",
    "tokenType": "Bearer",
    "user": {
      "id": "88888888-8888-4888-8888-888888888888",
      "name": "Alpha Cashier",
      "email": "cashier.a@swazei-pos.local",
      "role": "CASHIER",
      "merchantId": "22222222-2222-4222-8222-222222222222",
      "storeIds": ["33333333-3333-4333-8333-333333333333"]
    }
  }
}
The UUID values in examples are illustrative only. For real requests, copy the actual id returned by the relevant product or store API. An example UUID will fail if that record does not exist in your database.

Create Sale (POST /api/v1/stores/:storeId/sales) with header Idempotency-Key: pos-order-001:
{
  "items": [
    { "productId": "11111111-1111-4111-8111-111111111111", "quantity": 2 }
  ]
}
Response (201 Created):
{
  "success": true,
  "data": {
    "id": "66666666-6666-4666-8666-666666666666",
    "merchantId": "22222222-2222-4222-8222-222222222222",
    "storeId": "33333333-3333-4333-8333-333333333333",
    "userId": "88888888-8888-4888-8888-888888888888",
    "saleNumber": "SALE-1733220000000-A1B2C3",
    "subtotal": 50,
    "total": 50,
    "status": "COMPLETED",
    "paymentStatus": "SUCCESS",
    "items": [
      {
        "productId": "11111111-1111-4111-8111-111111111111",
        "productName": "Arabica Espresso Beans 1kg",
        "quantity": 2,
        "unitPrice": 25,
        "subtotal": 50
      }
    ],
    "payments": [
      {
        "provider": "mock_payment_provider",
        "transactionReference": "MOCK-TXN-ABC123DEF456",
        "amount": 50,
        "status": "SUCCESS"
      }
    ]
  }
}

# Sales Checkout Workflow
A POS checkout sends all cart items in one request:
POST /api/v1/stores/<store-uuid>/sales
Authorization: Bearer <jwt-token>
Idempotency-Key: <unique-key-for-this-checkout>
Content-Type: application/json
{
  "items": [
    {
      "productId": "<actual-product-uuid>",
      "quantity": 2
    }
  ]
}
Use the actual product UUID returned by POST /api/v1/products. Do not send a client-calculated price; the backend reads product prices from PostgreSQL. Generate a new Idempotency-Key for each new checkout. Reuse the same key only when retrying the same checkout request.

# Expected outcomes:
- Payment SUCCESS: sale becomes COMPLETED, payment becomes SUCCESS, and reserved stock remains deducted.
- Payment FAILED: sale and payment become FAILED, and reserved stock is restored.
- Provider timeout/exception: sale remains PENDING_PAYMENT and stock remains reserved until the payment outcome is reconciled. Do not assume a timeout means payment failure.
The configured mock outcome is controlled by MOCK_PAYMENT_DEFAULT_STATUS=SUCCESS or FAILED. This is a mock provider, not a live payment gateway.
Environment Configuration
Startup validation (src/config/env.validation.ts) enforces required variables before the app boots. .env and .env.test are ignored by .gitignore.
Variable	Description	Example (.env.example / .env.test.example)
NODE_ENV	Runtime mode	development / test
PORT	HTTP listen port	3004 for the current local setup; use your .env value
API_PREFIX	Global route prefix	api/v1
DATABASE_HOST	PostgreSQL host	localhost
DATABASE_PORT	PostgreSQL port	5432
DATABASE_USERNAME	PostgreSQL user	postgres
DATABASE_PASSWORD	PostgreSQL password	(set locally)
DATABASE_NAME	Database name	swazei_pos / swazei_pos_test
JWT_SECRET	JWT signing key	(set locally)
JWT_EXPIRES_IN	Token expiration	1d
REDIS_HOST	Redis host	localhost
REDIS_PORT	Redis port	6379
CACHE_TTL_SECONDS	Inventory cache TTL	300
MOCK_PAYMENT_DEFAULT_STATUS	Mock payment outcome	SUCCESS or FAILED


# Local Infrastructure Setup (Docker – Windows CMD)
If PostgreSQL 16 and Redis 7 are not installed natively on Windows, you can run dedicated containers using Docker Desktop. If the Swazei containers already exist, inspect/start those containers instead of creating duplicates.

Prerequisite: Install and start Docker Desktop for Windows, then run the following commands in Windows Command Prompt (cmd.exe).
1. Create and start the PostgreSQL 16 container (host port 5434):
   docker run -d --name swazei-postgres --restart unless-stopped -e POSTGRES_USER=swazei_admin -e POSTGRES_PASSWORD=CHANGE_ME_LOCAL_DB_PASSWORD -e POSTGRES_DB=swazei_pos -p 5434:5432 -v swazei-postgres-data:/var/lib/postgresql/data postgres:16-alpine
   Replace CHANGE_ME_LOCAL_DB_PASSWORD with a strong local password.
2. Create the separate E2E test database (swazei_pos_test):
   Only run CREATE DATABASE if swazei_pos_test does not already exist:
   docker exec swazei-postgres psql -U swazei_admin -d swazei_pos -c "\l"
   docker exec swazei-postgres psql -U swazei_admin -d swazei_pos -c "CREATE DATABASE swazei_pos_test;"
3. Create and start the Redis 7 container (host port 6380):
   docker run -d --name swazei-redis --restart unless-stopped -p 6380:6379 -v swazei-redis-data:/data redis:7-alpine
4. Verify container status, logs, and connectivity:
   docker ps
   docker logs swazei-postgres
   docker logs swazei-redis
   docker exec swazei-postgres pg_isready -U swazei_admin
   docker exec swazei-postgres psql -U swazei_admin -d swazei_pos -c "SELECT current_database(), current_user;"
   docker exec swazei-postgres psql -U swazei_admin -d swazei_pos_test -c "SELECT current_database(), current_user;"
   docker exec swazei-redis redis-cli ping
   Expected Redis output: PONG.
5. Start existing stopped containers (on subsequent restarts):
   docker start swazei-postgres swazei-redis
6. Configure .env and .env.test for ports 5434 and 6380:
   copy .env.example .env
   copy .env.test.example .env.test
   Set the matching values in .env (development):
   NODE_ENV=development
   PORT=3004
   API_PREFIX=api/v1
   DATABASE_HOST=localhost
   DATABASE_PORT=5434
   DATABASE_USERNAME=swazei_admin
   DATABASE_PASSWORD=CHANGE_ME_LOCAL_DB_PASSWORD
   DATABASE_NAME=swazei_pos
   JWT_SECRET=CHANGE_ME_DEV_JWT_SECRET
   JWT_EXPIRES_IN=1d
   REDIS_HOST=localhost
   REDIS_PORT=6380
   CACHE_TTL_SECONDS=300
   MOCK_PAYMENT_DEFAULT_STATUS=SUCCESS
   Set the matching values in .env.test (E2E tests):
   NODE_ENV=test
   PORT=3001
   API_PREFIX=api/v1
   DATABASE_HOST=localhost
   DATABASE_PORT=5434
   DATABASE_USERNAME=swazei_admin
   DATABASE_PASSWORD=CHANGE_ME_LOCAL_DB_PASSWORD
   DATABASE_NAME=swazei_pos_test
   JWT_SECRET=CHANGE_ME_TEST_JWT_SECRET
   JWT_EXPIRES_IN=1d
   REDIS_HOST=localhost
   REDIS_PORT=6380
   CACHE_TTL_SECONDS=300
   MOCK_PAYMENT_DEFAULT_STATUS=SUCCESS
Docker Troubleshooting (Windows CMD)
- Container name already exists: Inspect existing containers with docker ps -a. If it is your existing Swazei container, start it with docker start swazei-postgres or docker start swazei-redis. Do not remove existing containers or volumes as a troubleshooting shortcut; that can destroy local project data.
- PostgreSQL port 5434 is occupied: Check which process holds the port with netstat -ano | findstr :5434. Either stop the conflicting process or map a free host port (for example -p 5435:5432) and update DATABASE_PORT in .env and .env.test.
- Redis port 6380 is occupied: Check with netstat -ano | findstr :6380. Map a free host port (for example -p 6381:6379) and update REDIS_PORT in .env and .env.test.
- PostgreSQL or Redis container is stopped: Start both containers with docker start swazei-postgres swazei-redis and check logs with docker logs swazei-postgres or docker logs swazei-redis.
Local Setup – Windows CMD
1. Install dependencies:
   npm install
2. Create environment files:
   copy .env.example .env
   copy .env.test.example .env.test
   Update .env (DATABASE_NAME=swazei_pos) and .env.test (DATABASE_NAME=swazei_pos_test) with your local PostgreSQL credentials, ports, Redis port, and distinct JWT_SECRET values.
3. Prepare PostgreSQL and Redis:
   Ensure PostgreSQL has two databases (swazei_pos for development, swazei_pos_test for E2E tests) and Redis is running on the configured REDIS_HOST:REDIS_PORT.
4. Run development migrations and seed data (swazei_pos):
   npm run migration:run
   npm run seed
   Seeded demo credentials (local development and testing only — do not use these accounts or password in production; password for all: Password123!):
   - superadmin@swazei-pos.local (SUPER_ADMIN)
   - admin.a@swazei-pos.local (MERCHANT_ADMIN, Merchant A)
   - manager.a@swazei-pos.local (STORE_MANAGER, Merchant A: Store A1 & A2)
   - cashier.a@swazei-pos.local (CASHIER, Merchant A: Store A1 only)
   - admin.b@swazei-pos.local (MERCHANT_ADMIN, Merchant B)
   - cashier.b@swazei-pos.local (CASHIER, Merchant B: Store B1)
5. Run test database migrations (swazei_pos_test):
   cmd /c "set NODE_ENV=test&& npm run migration:run"
   Do not seed swazei_pos_test; E2E tests manage their own fixtures and refuse cleanup unless the database name ends with _test.
6. Run the application and verify health / Swagger:
   npm run start:dev
   Verify the health endpoint and Swagger UI. The current local setup uses port 3004; if your .env has a different PORT, adjust these URLs:
   curl http://localhost:3004/api/v1
   Swagger URL: http://localhost:3004/api/docs
   For a production build:
   npm run build
   npm run start:prod
   
Testing
REM Unit tests (mocked repositories/providers, no DB required)
npm test

REM Ensure test schema is migrated before E2E tests
cmd /c "set NODE_ENV=test&& npm run migration:run"

REM PostgreSQL-backed E2E tests (uses .env.test -> swazei_pos_test)
npm run test:e2e

REM Build and lint
npm run build
npm run lint

# Key scenarios covered:
- Unit tests (src/**/*.spec.ts): Auth login/errors, JwtAuthGuard, RolesGuard, StoreAccessGuard, UsersService.assignUserToStore, ProductsService, InventoryService, IdempotencyService, PaymentsService / MockPaymentProvider, CacheService fallback, SalesService (checkout, payment failure restoration, timeout PENDING_PAYMENT, findAll, findOne), HttpExceptionFilter, and ResponseInterceptor.
- E2E tests (test/pos.e2e-spec.ts): Successful sale with server-side pricing, failed payment with inventory restoration, insufficient inventory (422), cross-tenant (404) and unassigned store (403) isolation, duplicate Idempotency-Key replay and payload mismatch (409), and concurrent Promise.all sales against limited stock.
Swagger Documentation
Swagger UI is served at http://localhost:3004/api/docs with Bearer authentication, request/query DTOs, and response schemas (LoginApiResponseDto, ProductApiResponseDto, InventoryApiResponseDto, SaleApiResponseDto, ApiErrorResponseDto).

# Postman Collection
Import postman/Swazei-POS.postman_collection.json into Postman. The login request includes a test script that stores accessToken in the collection variable for subsequent authenticated requests across products, inventory, sales, idempotency, and cross-tenant checks.

# Design Decisions and Trade-offs
- Two-phase sale transactions: Keeping the payment provider call outside database transactions prevents long-lived row locks under slow payment gateways. The trade-off is that a crash or timeout during payment leaves the sale in PENDING_PAYMENT with reserved stock, requiring manual or external reconciliation rather than assuming failure.
- Soft product deactivation: DELETE /api/v1/products/:id sets status = INACTIVE instead of deleting rows, preserving sale_items foreign-key integrity and historical receipts.
- Store-level inventory caching only: Caching GET /stores/:storeId/inventory reduces read load for POS terminals while avoiding stale stock checks during checkout (sales always read and lock live inventories rows in PostgreSQL).
- Dedicated *_test database guard: test/pos.e2e-spec.ts aborts table cleanup if the connected database name does not end in _test, preventing accidental wipes of development data.
Limitations and Future Improvements
- Mocked Payment Integration: PaymentsService uses MockPaymentProvider (MOCK_PAYMENT_DEFAULT_STATUS=SUCCESS|FAILED). Integrating a live payment gateway requires implementing PaymentProvider for the target processor and wiring it into PaymentsModule.
- Pending-Payment Reconciliation: Sales that enter PENDING_PAYMENT due to an unexpected provider error or timeout remain in PENDING_PAYMENT with reserved inventory and require manual or external status reconciliation.
- Merchant, Store, and User Provisioning: Tenant, store, and user records are provisioned via migrations and seed scripts rather than public self-service endpoints.
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { In, Repository } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { Role } from '../common/enums/role.enum';
import { StoreStatus } from '../common/enums/status.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MerchantsService } from '../merchants/merchants.service';
import { Store } from './entities/store.entity';
import { StoresService } from './stores.service';

describe('StoresService', () => {
  let service: StoresService;
  let repository: jest.Mocked<Repository<Store>>;
  let merchantsService: jest.Mocked<MerchantsService>;
  let cacheService: jest.Mocked<CacheService>;

  const storeA1 = {
    id: 'store-a1',
    merchantId: 'merchant-a',
    name: 'Alpha Flagship Store (A1)',
    address: '100 MG Road',
    status: StoreStatus.ACTIVE,
  } as Store;

  const storeA2 = {
    id: 'store-a2',
    merchantId: 'merchant-a',
    name: 'Alpha Express Kiosk (A2)',
    address: '22 Indiranagar',
    status: StoreStatus.ACTIVE,
  } as Store;

  const storeB1 = {
    id: 'store-b1',
    merchantId: 'merchant-b',
    name: 'Beta Central Store (B1)',
    address: '45 Linking Road',
    status: StoreStatus.ACTIVE,
  } as Store;

  const adminA: AuthenticatedUser = {
    id: 'admin-a',
    email: 'admin.a@swazei-pos.local',
    name: 'Alpha Merchant Admin',
    role: Role.MERCHANT_ADMIN,
    merchantId: 'merchant-a',
    storeIds: ['store-a1', 'store-a2'],
  };

  const cashierA: AuthenticatedUser = {
    id: 'cashier-a',
    email: 'cashier.a@swazei-pos.local',
    name: 'Alpha Cashier',
    role: Role.CASHIER,
    merchantId: 'merchant-a',
    storeIds: ['store-a1'],
  };

  const superAdmin: AuthenticatedUser = {
    id: 'super-1',
    email: 'superadmin@swazei-pos.local',
    name: 'Super Admin',
    role: Role.SUPER_ADMIN,
    merchantId: null,
    storeIds: [],
  };

  beforeEach(() => {
    repository = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: 'store-new', ...data })),
    } as unknown as jest.Mocked<Repository<Store>>;

    merchantsService = {
      findById: jest.fn().mockResolvedValue({ id: 'merchant-b' }),
    } as unknown as jest.Mocked<MerchantsService>;

    cacheService = {
      delByPattern: jest.fn().mockResolvedValue(undefined),
      buildStoreInventoryPattern: jest
        .fn()
        .mockReturnValue('pos:merchant:merchant-a:store:store-a1:inventory*'),
    } as unknown as jest.Mocked<CacheService>;

    service = new StoresService(repository, merchantsService, cacheService);
  });

  it('should return all active stores of their merchant for MERCHANT_ADMIN', async () => {
    repository.find.mockResolvedValue([storeA1, storeA2]);

    const result = await service.findAccessibleStores(adminA);

    expect(repository.find).toHaveBeenCalledWith({
      where: { merchantId: 'merchant-a', status: StoreStatus.ACTIVE },
      order: { name: 'ASC' },
    });
    expect(result).toEqual([storeA1, storeA2]);
  });

  it('should return only assigned active stores scoped to merchant for STORE_MANAGER and CASHIER', async () => {
    repository.find.mockResolvedValue([storeA1]);

    const result = await service.findAccessibleStores(cashierA);

    expect(repository.find).toHaveBeenCalledWith({
      where: {
        id: In(['store-a1']),
        merchantId: 'merchant-a',
        status: StoreStatus.ACTIVE,
      },
      order: { name: 'ASC' },
    });
    expect(result).toEqual([storeA1]);
  });

  it('should return all active stores across merchants for SUPER_ADMIN', async () => {
    repository.find.mockResolvedValue([storeA1, storeA2, storeB1]);

    const result = await service.findAccessibleStores(superAdmin);

    expect(repository.find).toHaveBeenCalledWith({
      where: { status: StoreStatus.ACTIVE },
      order: { name: 'ASC' },
    });
    expect(result).toEqual([storeA1, storeA2, storeB1]);
  });

  it('should allow MERCHANT_ADMIN to create a store under their own merchant', async () => {
    const created = await service.create(adminA, {
      name: 'Alpha Mall Store',
      address: 'Phoenix Mall',
    });

    expect(created.merchantId).toBe('merchant-a');
    expect(created.name).toBe('Alpha Mall Store');
    expect(created.status).toBe(StoreStatus.ACTIVE);
  });

  it('should reject client-supplied merchantId when creating a store as MERCHANT_ADMIN', async () => {
    await expect(
      service.create(adminA, {
        name: 'Spoofed Store',
        merchantId: 'merchant-b',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should allow SUPER_ADMIN to create a store for a valid merchantId and reject missing merchantId', async () => {
    await expect(
      service.create(superAdmin, { name: 'Missing Merchant Store' }),
    ).rejects.toThrow(BadRequestException);

    const created = await service.create(superAdmin, {
      name: 'Beta Express Store',
      merchantId: 'merchant-b',
    });

    expect(merchantsService.findById).toHaveBeenCalledWith('merchant-b');
    expect(created.merchantId).toBe('merchant-b');
  });

  it('should enforce tenant and assignment rules in findOneForUser', async () => {
    repository.findOne.mockResolvedValue(storeB1);
    await expect(service.findOneForUser(adminA, 'store-b1')).rejects.toThrow(
      NotFoundException,
    );

    repository.findOne.mockResolvedValue(storeA2);
    await expect(service.findOneForUser(cashierA, 'store-a2')).rejects.toThrow(
      ForbiddenException,
    );

    repository.findOne.mockResolvedValue(storeA1);
    await expect(service.findOneForUser(cashierA, 'store-a1')).resolves.toEqual(
      storeA1,
    );
  });

  it('should update own merchant store, invalidate cache, and reject cross-tenant update', async () => {
    repository.findOne.mockResolvedValue(storeB1);
    await expect(
      service.update(adminA, 'store-b1', { name: 'Hacked' }),
    ).rejects.toThrow(NotFoundException);

    repository.findOne.mockResolvedValue({ ...storeA1 });
    const updated = await service.update(adminA, 'store-a1', {
      status: StoreStatus.INACTIVE,
    });

    expect(updated.status).toBe(StoreStatus.INACTIVE);
    expect(cacheService.delByPattern).toHaveBeenCalledWith(
      'pos:merchant:merchant-a:store:store-a1:inventory*',
    );
  });

  it('should enforce merchant isolation in findByIdAndMerchant', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(
      service.findByIdAndMerchant('store-b1', 'merchant-a'),
    ).rejects.toThrow(NotFoundException);
  });
});

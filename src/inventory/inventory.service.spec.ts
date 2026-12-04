import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { ProductStatus } from '../common/enums/status.enum';
import { ProductsRepository } from '../products/products.repository';
import { StoresService } from '../stores/stores.service';
import { Inventory } from './entities/inventory.entity';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';

describe('InventoryService', () => {
  const merchantId = 'merchant-a';
  const storeId = '11111111-1111-4111-8111-111111111111';
  const productId = '22222222-2222-4222-8222-222222222222';

  let service: InventoryService;
  let inventoryRepository: jest.Mocked<InventoryRepository>;
  let productsRepository: jest.Mocked<ProductsRepository>;
  let storesService: jest.Mocked<StoresService>;
  let cacheService: jest.Mocked<CacheService>;
  let dataSource: jest.Mocked<DataSource>;

  let inventoryRecord: Inventory;

  beforeEach(() => {
    inventoryRecord = {
      id: 'inv-1',
      storeId,
      productId,
      quantity: 10,
      updatedAt: new Date(),
    } as Inventory;

    inventoryRepository = {
      createAndSave: jest.fn().mockResolvedValue(inventoryRecord),
      findByStoreAndProduct: jest.fn().mockResolvedValue(inventoryRecord),
      findAllByStore: jest.fn().mockResolvedValue({ items: [inventoryRecord], total: 1 }),
    } as unknown as jest.Mocked<InventoryRepository>;

    productsRepository = {
      findByIdAndMerchant: jest.fn().mockResolvedValue({
        id: productId,
        merchantId,
        name: 'Espresso',
        status: ProductStatus.ACTIVE,
      }),
    } as unknown as jest.Mocked<ProductsRepository>;

    storesService = {
      findById: jest.fn().mockResolvedValue({ id: storeId, merchantId }),
    } as unknown as jest.Mocked<StoresService>;

    cacheService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      delByPattern: jest.fn().mockResolvedValue(undefined),
      buildStoreInventoryPrefix: jest
        .fn()
        .mockReturnValue(`pos:merchant:${merchantId}:store:${storeId}:inventory`),
      buildStoreInventoryPattern: jest
        .fn()
        .mockReturnValue(`pos:merchant:${merchantId}:store:${storeId}:inventory*`),
    } as unknown as jest.Mocked<CacheService>;

    const mockQueryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager: {
        findOne: jest.fn().mockResolvedValue(inventoryRecord),
        save: jest.fn(async (_e, data) => data),
      },
    };

    dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
    } as unknown as jest.Mocked<DataSource>;

    service = new InventoryService(
      inventoryRepository,
      productsRepository,
      storesService,
      cacheService,
      dataSource,
    );
  });

  describe('create', () => {
    it('should initialize inventory for an active merchant product and invalidate cache', async () => {
      inventoryRepository.findByStoreAndProduct
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(inventoryRecord);

      const result = await service.create(storeId, { productId, quantity: 10 });

      expect(inventoryRepository.createAndSave).toHaveBeenCalledWith({
        storeId,
        productId,
        quantity: 10,
      });
      expect(cacheService.delByPattern).toHaveBeenCalledWith(
        `pos:merchant:${merchantId}:store:${storeId}:inventory*`,
      );
      expect(result).toEqual(inventoryRecord);
    });

    it('should reject inventory initialization for an INACTIVE product with 422', async () => {
      productsRepository.findByIdAndMerchant.mockResolvedValue({
        id: productId,
        merchantId,
        name: 'Discontinued Beans',
        status: ProductStatus.INACTIVE,
      } as never);

      await expect(
        service.create(storeId, { productId, quantity: 10 }),
      ).rejects.toThrow(UnprocessableEntityException);
      expect(inventoryRepository.createAndSave).not.toHaveBeenCalled();
    });

    it('should reject duplicate store-product inventory with 409 Conflict', async () => {
      inventoryRepository.findByStoreAndProduct.mockResolvedValue(inventoryRecord);

      await expect(
        service.create(storeId, { productId, quantity: 10 }),
      ).rejects.toThrow(ConflictException);
      expect(inventoryRepository.createAndSave).not.toHaveBeenCalled();
    });

    it('should reject cross-tenant product with 404 NotFoundException', async () => {
      productsRepository.findByIdAndMerchant.mockResolvedValue(null);

      await expect(
        service.create(storeId, { productId: 'other-merchant-prod', quantity: 10 }),
      ).rejects.toThrow(NotFoundException);
      expect(inventoryRepository.createAndSave).not.toHaveBeenCalled();
    });
  });

  it('should return cached inventory when available', async () => {
    const cachedPayload = {
      data: [inventoryRecord],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    };
    cacheService.get.mockResolvedValue(cachedPayload);

    const result = await service.findAll(storeId, { page: 1, limit: 20 });

    expect(result).toEqual(cachedPayload);
    expect(inventoryRepository.findAllByStore).not.toHaveBeenCalled();
  });

  it('should reject negative resulting inventory quantity with 422', async () => {
    await expect(
      service.update(storeId, productId, { adjustment: -15 }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('should reject inventory updates for an INACTIVE product with 422', async () => {
    productsRepository.findByIdAndMerchant.mockResolvedValue({
      id: productId,
      merchantId,
      name: 'Discontinued Beans',
      status: ProductStatus.INACTIVE,
    } as never);

    await expect(
      service.update(storeId, productId, { quantity: 20 }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('should update inventory and invalidate store cache', async () => {
    await service.update(storeId, productId, { adjustment: -4 });

    expect(inventoryRecord.quantity).toBe(6);
    expect(cacheService.delByPattern).toHaveBeenCalledWith(
      `pos:merchant:${merchantId}:store:${storeId}:inventory*`,
    );
  });
});

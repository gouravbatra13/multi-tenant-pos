import { ConflictException, NotFoundException } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { Role } from '../common/enums/role.enum';
import { ProductStatus } from '../common/enums/status.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ProductsRepository } from './products.repository';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let repository: jest.Mocked<ProductsRepository>;
  let cacheService: jest.Mocked<CacheService>;

  const merchantAUser: AuthenticatedUser = {
    id: 'user-a',
    email: 'admin.a@swazei-pos.local',
    name: 'Admin A',
    role: Role.MERCHANT_ADMIN,
    merchantId: 'merchant-a',
    storeIds: [],
  };

  beforeEach(() => {
    repository = {
      createAndSave: jest.fn(),
      save: jest.fn(),
      findByIdAndMerchant: jest.fn(),
      findBySkuAndMerchant: jest.fn(),
      findAllByMerchant: jest.fn(),
    } as unknown as jest.Mocked<ProductsRepository>;

    cacheService = {
      delByPattern: jest.fn().mockResolvedValue(undefined),
      buildMerchantInventoryPattern: jest
        .fn()
        .mockReturnValue('pos:merchant:merchant-a:store:*:inventory*'),
    } as unknown as jest.Mocked<CacheService>;

    service = new ProductsService(repository, cacheService);
  });

  it('should create a product and invalidate merchant cache', async () => {
    repository.findBySkuAndMerchant.mockResolvedValue(null);
    repository.createAndSave.mockResolvedValue({
      id: 'prod-1',
      merchantId: 'merchant-a',
      name: 'Espresso',
      sku: 'COF-001',
      price: 25,
      status: ProductStatus.ACTIVE,
    } as never);

    const created = await service.create(merchantAUser, {
      name: 'Espresso',
      sku: 'COF-001',
      price: 25,
    });

    expect(created.id).toBe('prod-1');
    expect(cacheService.delByPattern).toHaveBeenCalledWith(
      'pos:merchant:merchant-a:store:*:inventory*',
    );
  });

  it('should reject duplicate SKU within the same merchant with 409', async () => {
    repository.findBySkuAndMerchant.mockResolvedValue({
      id: 'existing-prod',
      sku: 'COF-001',
      merchantId: 'merchant-a',
    } as never);

    await expect(
      service.create(merchantAUser, {
        name: 'Espresso',
        sku: 'COF-001',
        price: 25,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should return 404 when accessing another merchant product', async () => {
    repository.findByIdAndMerchant.mockResolvedValue(null);

    await expect(
      service.findOne(merchantAUser, 'merchant-b-product-id'),
    ).rejects.toThrow(NotFoundException);
    expect(repository.findByIdAndMerchant).toHaveBeenCalledWith(
      'merchant-b-product-id',
      'merchant-a',
    );
  });
});

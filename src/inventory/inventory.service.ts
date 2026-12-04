import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { ProductStatus } from '../common/enums/status.enum';
import { ProductsRepository } from '../products/products.repository';
import { StoresService } from '../stores/stores.service';
import { CreateInventoryDto } from './dto/create-inventory.dto';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { UpdateInventoryDto } from './dto/update-inventory.dto';
import { Inventory } from './entities/inventory.entity';
import { InventoryRepository } from './inventory.repository';

@Injectable()
export class InventoryService {
  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly productsRepository: ProductsRepository,
    private readonly storesService: StoresService,
    private readonly cacheService: CacheService,
    private readonly dataSource: DataSource,
  ) { }

  async create(storeId: string, dto: CreateInventoryDto): Promise<Inventory> {
    const store = await this.storesService.findById(storeId);
    const product = await this.productsRepository.findByIdAndMerchant(
      dto.productId,
      store.merchantId,
    );
    if (!product) {
      throw new NotFoundException('Product not found for this merchant');
    }
    if (product.status !== ProductStatus.ACTIVE) {
      throw new UnprocessableEntityException(
        `Product "${product.name}" is inactive`,
      );
    }

    const existing = await this.inventoryRepository.findByStoreAndProduct(
      storeId,
      dto.productId,
    );
    if (existing) {
      throw new ConflictException(
        'Inventory record already exists for this product in this store',
      );
    }

    const created = await this.inventoryRepository.createAndSave({
      storeId,
      productId: dto.productId,
      quantity: dto.quantity,
    });

    await this.cacheService.delByPattern(
      this.cacheService.buildStoreInventoryPattern(store.merchantId, storeId),
    );

    const saved = await this.inventoryRepository.findByStoreAndProduct(
      storeId,
      dto.productId,
    );
    return saved ?? created;
  }

  async findAll(storeId: string, query: QueryInventoryDto) {
    const store = await this.storesService.findById(storeId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const cacheKey = `${this.cacheService.buildStoreInventoryPrefix(
      store.merchantId,
      storeId,
    )}:p=${page}:l=${limit}:s=${query.search ?? ''}:st=${query.status ?? ''}`;

    const cached = await this.cacheService.get<{
      data: Inventory[];
      meta: Record<string, unknown>;
    }>(cacheKey);
    if (cached) {
      return cached;
    }

    const { items, total } = await this.inventoryRepository.findAllByStore(
      storeId,
      store.merchantId,
      query,
    );

    const result = {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };

    await this.cacheService.set(cacheKey, result);
    return result;
  }

  async findOne(storeId: string, productId: string): Promise<Inventory> {
    const store = await this.storesService.findById(storeId);
    const product = await this.productsRepository.findByIdAndMerchant(
      productId,
      store.merchantId,
    );
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const inventory = await this.inventoryRepository.findByStoreAndProduct(
      storeId,
      productId,
    );
    if (!inventory) {
      throw new NotFoundException('Inventory record not found for this store');
    }

    return inventory;
  }

  async update(
    storeId: string,
    productId: string,
    dto: UpdateInventoryDto,
  ): Promise<Inventory> {
    if (dto.quantity === undefined && dto.adjustment === undefined) {
      throw new BadRequestException(
        'Either quantity or adjustment must be provided',
      );
    }
    if (dto.quantity !== undefined && dto.adjustment !== undefined) {
      throw new BadRequestException(
        'Provide either quantity or adjustment, not both',
      );
    }

    const store = await this.storesService.findById(storeId);
    const product = await this.productsRepository.findByIdAndMerchant(
      productId,
      store.merchantId,
    );
    if (!product) {
      throw new NotFoundException('Product not found for this merchant');
    }
    if (product.status !== ProductStatus.ACTIVE) {
      throw new UnprocessableEntityException(
        `Product "${product.name}" is inactive`,
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let updated: Inventory;
    try {
      const inventory = await queryRunner.manager.findOne(Inventory, {
        where: { storeId, productId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!inventory) {
        throw new NotFoundException('Inventory record not found for this store');
      }

      const nextQuantity =
        dto.quantity !== undefined
          ? dto.quantity
          : inventory.quantity + (dto.adjustment ?? 0);

      if (nextQuantity < 0) {
        throw new UnprocessableEntityException(
          'Inventory quantity cannot be negative',
        );
      }

      inventory.quantity = nextQuantity;
      updated = await queryRunner.manager.save(Inventory, inventory);
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    await this.cacheService.delByPattern(
      this.cacheService.buildStoreInventoryPattern(store.merchantId, storeId),
    );

    const reloaded = await this.inventoryRepository.findByStoreAndProduct(
      storeId,
      updated.productId,
    );
    return reloaded ?? updated;
  }
}

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { Inventory } from './entities/inventory.entity';

@Injectable()
export class InventoryRepository {
  constructor(
    @InjectRepository(Inventory)
    private readonly repository: Repository<Inventory>,
  ) { }

  async createAndSave(data: Partial<Inventory>): Promise<Inventory> {
    const inventory = this.repository.create(data);
    return this.repository.save(inventory);
  }

  async findByStoreAndProduct(
    storeId: string,
    productId: string,
  ): Promise<Inventory | null> {
    return this.repository.findOne({
      where: { storeId, productId },
      relations: ['product'],
    });
  }

  async findAllByStore(
    storeId: string,
    merchantId: string,
    query: QueryInventoryDto,
  ): Promise<{ items: Inventory[]; total: number }> {
    const { page = 1, limit = 20, search, status } = query;

    const qb = this.repository
      .createQueryBuilder('inventory')
      .innerJoinAndSelect('inventory.product', 'product')
      .where('inventory.storeId = :storeId', { storeId })
      .andWhere('product.merchantId = :merchantId', { merchantId });

    if (status) {
      qb.andWhere('product.status = :status', { status });
    }

    if (search) {
      qb.andWhere(
        '(LOWER(product.name) LIKE LOWER(:search) OR LOWER(product.sku) LIKE LOWER(:search))',
        { search: `%${search}%` },
      );
    }

    qb.orderBy('product.name', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }
}

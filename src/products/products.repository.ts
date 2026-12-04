import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QueryProductDto } from './dto/query-product.dto';
import { Product } from './entities/product.entity';

@Injectable()
export class ProductsRepository {
  constructor(
    @InjectRepository(Product)
    private readonly repository: Repository<Product>,
  ) { }

  async createAndSave(data: Partial<Product>): Promise<Product> {
    const product = this.repository.create(data);
    return this.repository.save(product);
  }

  async save(product: Product): Promise<Product> {
    return this.repository.save(product);
  }

  async findByIdAndMerchant(id: string, merchantId: string): Promise<Product | null> {
    return this.repository.findOne({
      where: { id, merchantId },
    });
  }

  async findBySkuAndMerchant(sku: string, merchantId: string): Promise<Product | null> {
    return this.repository.findOne({
      where: { sku, merchantId },
    });
  }

  async findAllByMerchant(
    merchantId: string,
    query: QueryProductDto,
  ): Promise<{ items: Product[]; total: number }> {
    const { page = 1, limit = 20, search, sku, status } = query;

    const qb = this.repository
      .createQueryBuilder('product')
      .where('product.merchantId = :merchantId', { merchantId });

    if (status) {
      qb.andWhere('product.status = :status', { status });
    }

    if (sku) {
      qb.andWhere('LOWER(product.sku) LIKE LOWER(:sku)', { sku: `%${sku}%` });
    }

    if (search) {
      qb.andWhere(
        '(LOWER(product.name) LIKE LOWER(:search) OR LOWER(product.sku) LIKE LOWER(:search))',
        { search: `%${search}%` },
      );
    }

    qb.orderBy('product.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }
}

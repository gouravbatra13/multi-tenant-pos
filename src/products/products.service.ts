import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { ProductStatus } from '../common/enums/status.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { Product } from './entities/product.entity';
import { ProductsRepository } from './products.repository';

@Injectable()
export class ProductsService {
  constructor(
    private readonly productsRepository: ProductsRepository,
    private readonly cacheService: CacheService,
  ) { }

  async create(
    user: AuthenticatedUser,
    dto: CreateProductDto,
  ): Promise<Product> {
    const merchantId = this.requireMerchantId(user);

    const existing = await this.productsRepository.findBySkuAndMerchant(
      dto.sku.trim(),
      merchantId,
    );
    if (existing) {
      throw new ConflictException(`Product with SKU "${dto.sku}" already exists`);
    }

    const product = await this.productsRepository.createAndSave({
      merchantId,
      name: dto.name.trim(),
      sku: dto.sku.trim(),
      description: dto.description?.trim() ?? null,
      price: dto.price,
      status: dto.status ?? ProductStatus.ACTIVE,
    });

    await this.cacheService.delByPattern(
      this.cacheService.buildMerchantInventoryPattern(merchantId),
    );

    return product;
  }

  async findAll(user: AuthenticatedUser, query: QueryProductDto) {
    const merchantId = this.requireMerchantId(user);
    const { items, total } = await this.productsRepository.findAllByMerchant(
      merchantId,
      query,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(user: AuthenticatedUser, id: string): Promise<Product> {
    const merchantId = this.requireMerchantId(user);
    const product = await this.productsRepository.findByIdAndMerchant(id, merchantId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return product;
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateProductDto,
  ): Promise<Product> {
    const merchantId = this.requireMerchantId(user);
    const product = await this.productsRepository.findByIdAndMerchant(id, merchantId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (dto.sku !== undefined && dto.sku.trim() !== product.sku) {
      const duplicate = await this.productsRepository.findBySkuAndMerchant(
        dto.sku.trim(),
        merchantId,
      );
      if (duplicate && duplicate.id !== product.id) {
        throw new ConflictException(`Product with SKU "${dto.sku}" already exists`);
      }
      product.sku = dto.sku.trim();
    }

    if (dto.name !== undefined) {
      product.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      product.description = dto.description?.trim() ?? null;
    }
    if (dto.price !== undefined) {
      product.price = dto.price;
    }
    if (dto.status !== undefined) {
      product.status = dto.status;
    }

    const updated = await this.productsRepository.save(product);

    await this.cacheService.delByPattern(
      this.cacheService.buildMerchantInventoryPattern(merchantId),
    );

    return updated;
  }

  async remove(user: AuthenticatedUser, id: string): Promise<Product> {
    const merchantId = this.requireMerchantId(user);
    const product = await this.productsRepository.findByIdAndMerchant(id, merchantId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    product.status = ProductStatus.INACTIVE;
    const deactivated = await this.productsRepository.save(product);

    await this.cacheService.delByPattern(
      this.cacheService.buildMerchantInventoryPattern(merchantId),
    );

    return deactivated;
  }

  private requireMerchantId(user: AuthenticatedUser): string {
    if (!user.merchantId) {
      throw new ForbiddenException('Merchant context is required for product operations');
    }
    return user.merchantId;
  }
}

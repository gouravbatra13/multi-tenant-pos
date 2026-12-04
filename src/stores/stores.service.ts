import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CacheService } from '../cache/cache.service';
import { Role } from '../common/enums/role.enum';
import { StoreStatus } from '../common/enums/status.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { MerchantsService } from '../merchants/merchants.service';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { Store } from './entities/store.entity';

@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private readonly storeRepository: Repository<Store>,
    private readonly merchantsService: MerchantsService,
    private readonly cacheService: CacheService,
  ) { }

  async findById(id: string): Promise<Store> {
    const store = await this.storeRepository.findOne({ where: { id } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    return store;
  }

  async findByIdAndMerchant(id: string, merchantId: string): Promise<Store> {
    const store = await this.storeRepository.findOne({
      where: { id, merchantId },
    });
    if (!store) {
      throw new NotFoundException('Store not found');
    }
    return store;
  }

  async findByMerchant(merchantId: string): Promise<Store[]> {
    return this.storeRepository.find({ where: { merchantId } });
  }

  async findActiveByMerchant(merchantId: string): Promise<Store[]> {
    return this.storeRepository.find({
      where: { merchantId, status: StoreStatus.ACTIVE },
      order: { name: 'ASC' },
    });
  }

  async findActiveByIdsAndMerchant(
    storeIds: string[],
    merchantId: string,
  ): Promise<Store[]> {
    if (storeIds.length === 0) {
      return [];
    }
    return this.storeRepository.find({
      where: { id: In(storeIds), merchantId, status: StoreStatus.ACTIVE },
      order: { name: 'ASC' },
    });
  }

  async findAllActive(): Promise<Store[]> {
    return this.storeRepository.find({
      where: { status: StoreStatus.ACTIVE },
      order: { name: 'ASC' },
    });
  }

  async create(user: AuthenticatedUser, dto: CreateStoreDto): Promise<Store> {
    let targetMerchantId: string;

    if (user.role === Role.SUPER_ADMIN) {
      if (!dto.merchantId) {
        throw new BadRequestException(
          'merchantId is required when creating a store as SUPER_ADMIN',
        );
      }
      await this.merchantsService.findById(dto.merchantId);
      targetMerchantId = dto.merchantId;
    } else {
      if (dto.merchantId !== undefined) {
        throw new ForbiddenException(
          'Only SUPER_ADMIN may specify merchantId',
        );
      }
      if (!user.merchantId) {
        throw new ForbiddenException('Merchant context is required');
      }
      targetMerchantId = user.merchantId;
    }

    const store = this.storeRepository.create({
      merchantId: targetMerchantId,
      name: dto.name.trim(),
      address: dto.address?.trim() ?? null,
      status: dto.status ?? StoreStatus.ACTIVE,
    });

    return this.storeRepository.save(store);
  }

  async findAccessibleStores(user: AuthenticatedUser): Promise<Store[]> {
    if (user.role === Role.SUPER_ADMIN) {
      return this.findAllActive();
    }

    if (!user.merchantId) {
      return [];
    }

    if (user.role === Role.MERCHANT_ADMIN) {
      return this.findActiveByMerchant(user.merchantId);
    }

    return this.findActiveByIdsAndMerchant(user.storeIds, user.merchantId);
  }

  async findOneForUser(user: AuthenticatedUser, id: string): Promise<Store> {
    const store = await this.findById(id);

    if (user.role === Role.SUPER_ADMIN) {
      return store;
    }

    if (!user.merchantId || store.merchantId !== user.merchantId) {
      throw new NotFoundException('Store not found');
    }

    if (user.role !== Role.MERCHANT_ADMIN && !user.storeIds.includes(id)) {
      throw new ForbiddenException('You are not assigned to this store');
    }

    return store;
  }

  async update(
    user: AuthenticatedUser,
    id: string,
    dto: UpdateStoreDto,
  ): Promise<Store> {
    const store = await this.findById(id);

    if (user.role !== Role.SUPER_ADMIN) {
      if (!user.merchantId || store.merchantId !== user.merchantId) {
        throw new NotFoundException('Store not found');
      }
    }

    if (dto.name !== undefined) {
      store.name = dto.name.trim();
    }
    if (dto.address !== undefined) {
      store.address = dto.address?.trim() ?? null;
    }
    if (dto.status !== undefined) {
      store.status = dto.status;
    }

    const updated = await this.storeRepository.save(store);

    await this.cacheService.delByPattern(
      this.cacheService.buildStoreInventoryPattern(store.merchantId, store.id),
    );

    return updated;
  }
}

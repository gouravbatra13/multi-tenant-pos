import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Store } from '../stores/entities/store.entity';
import { UserStore } from './entities/user-store.entity';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserStore)
    private readonly userStoreRepository: Repository<UserStore>,
    @InjectRepository(Store)
    private readonly storeRepository: Repository<Store>,
  ) { }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .leftJoinAndSelect('user.userStores', 'userStores')
      .leftJoinAndSelect('user.merchant', 'merchant')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getOne();
  }

  async findByIdWithStores(id: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id },
      relations: ['userStores', 'merchant'],
    });
  }

  async assignUserToStore(userId: string, storeId: string): Promise<UserStore> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const store = await this.storeRepository.findOne({ where: { id: storeId } });
    if (!store) {
      throw new NotFoundException('Store not found');
    }

    if (user.merchantId !== store.merchantId) {
      throw new BadRequestException(
        'User and store must belong to the same merchant',
      );
    }

    const existing = await this.userStoreRepository.findOne({
      where: { userId, storeId },
    });
    if (existing) {
      return existing;
    }

    const userStore = this.userStoreRepository.create({ userId, storeId });
    return this.userStoreRepository.save(userStore);
  }
}

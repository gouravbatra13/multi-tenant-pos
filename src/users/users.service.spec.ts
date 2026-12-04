import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Store } from '../stores/entities/store.entity';
import { UserStore } from './entities/user-store.entity';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let userRepository: jest.Mocked<Repository<User>>;
  let userStoreRepository: jest.Mocked<Repository<UserStore>>;
  let storeRepository: jest.Mocked<Repository<Store>>;

  beforeEach(() => {
    userRepository = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<User>>;

    userStoreRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: 'us-1', ...data })),
    } as unknown as jest.Mocked<Repository<UserStore>>;

    storeRepository = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<Store>>;

    service = new UsersService(userRepository, userStoreRepository, storeRepository);
  });

  it('should assign user to a store belonging to the same merchant', async () => {
    userRepository.findOne.mockResolvedValue({
      id: 'user-1',
      merchantId: 'merchant-a',
    } as User);
    storeRepository.findOne.mockResolvedValue({
      id: 'store-a1',
      merchantId: 'merchant-a',
    } as Store);
    userStoreRepository.findOne.mockResolvedValue(null);

    const result = await service.assignUserToStore('user-1', 'store-a1');

    expect(result.userId).toBe('user-1');
    expect(result.storeId).toBe('store-a1');
    expect(userStoreRepository.save).toHaveBeenCalledTimes(1);
  });

  it('should reject cross-merchant user-store assignment with 400 BadRequestException', async () => {
    userRepository.findOne.mockResolvedValue({
      id: 'user-1',
      merchantId: 'merchant-a',
    } as User);
    storeRepository.findOne.mockResolvedValue({
      id: 'store-b1',
      merchantId: 'merchant-b',
    } as Store);

    await expect(
      service.assignUserToStore('user-1', 'store-b1'),
    ).rejects.toThrow(BadRequestException);
    expect(userStoreRepository.save).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when user or store does not exist', async () => {
    userRepository.findOne.mockResolvedValue(null);

    await expect(
      service.assignUserToStore('missing-user', 'store-a1'),
    ).rejects.toThrow(NotFoundException);
  });
});

import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role } from '../common/enums/role.enum';
import { MerchantStatus, UserStatus } from '../common/enums/status.enum';
import { StoresService } from '../stores/stores.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let jwtService: jest.Mocked<JwtService>;
  let storesService: jest.Mocked<StoresService>;

  beforeEach(() => {
    usersService = {
      findByEmailWithPassword: jest.fn(),
    } as unknown as jest.Mocked<UsersService>;

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed.jwt.token'),
    } as unknown as jest.Mocked<JwtService>;

    storesService = {
      findActiveByMerchant: jest.fn(),
      findActiveByIdsAndMerchant: jest.fn(),
    } as unknown as jest.Mocked<StoresService>;

    authService = new AuthService(usersService, jwtService, storesService);
  });

  it('should return all active merchant stores for MERCHANT_ADMIN on login', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'user-1',
      name: 'Admin A',
      email: 'admin.a@swazei-pos.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.ACTIVE },
      userStores: [],
    } as never);
    storesService.findActiveByMerchant.mockResolvedValue([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
      { id: 'store-a2', name: 'Alpha Express Kiosk (A2)' },
    ] as never);

    const result = await authService.login({
      email: 'admin.a@swazei-pos.local',
      password: 'Password123!',
    });

    expect(result.accessToken).toBe('signed.jwt.token');
    expect(result.tokenType).toBe('Bearer');
    expect(result.user.merchantId).toBe('merchant-a');
    expect(result.user.storeIds).toEqual(['store-a1', 'store-a2']);
    expect(result.user.stores).toEqual([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
      { id: 'store-a2', name: 'Alpha Express Kiosk (A2)' },
    ]);
    expect(storesService.findActiveByMerchant).toHaveBeenCalledWith('merchant-a');
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 'user-1',
      email: 'admin.a@swazei-pos.local',
      role: Role.MERCHANT_ADMIN,
      merchantId: 'merchant-a',
    });
  });

  it('should return only assigned active stores for CASHIER and STORE_MANAGER on login', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'user-2',
      name: 'Cashier A',
      email: 'cashier.a@swazei-pos.local',
      password: passwordHash,
      role: Role.CASHIER,
      status: UserStatus.ACTIVE,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.ACTIVE },
      userStores: [{ storeId: 'store-a1' }],
    } as never);
    storesService.findActiveByIdsAndMerchant.mockResolvedValue([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
    ] as never);

    const result = await authService.login({
      email: 'cashier.a@swazei-pos.local',
      password: 'Password123!',
    });

    expect(storesService.findActiveByIdsAndMerchant).toHaveBeenCalledWith(
      ['store-a1'],
      'merchant-a',
    );
    expect(result.user.storeIds).toEqual(['store-a1']);
    expect(result.user.stores).toEqual([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
    ]);
  });

  it('should return empty store lists for SUPER_ADMIN on login', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'super-1',
      name: 'Super Admin',
      email: 'superadmin@swazei-pos.local',
      password: passwordHash,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      merchantId: null,
      merchant: null,
      userStores: [],
    } as never);

    const result = await authService.login({
      email: 'superadmin@swazei-pos.local',
      password: 'Password123!',
    });

    expect(result.user.storeIds).toEqual([]);
    expect(result.user.stores).toEqual([]);
    expect(storesService.findActiveByMerchant).not.toHaveBeenCalled();
  });

  it('should reject invalid password', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'user-1',
      email: 'admin.a@swazei-pos.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.ACTIVE },
    } as never);

    await expect(
      authService.login({
        email: 'admin.a@swazei-pos.local',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('should reject inactive user or inactive merchant', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: 'user-1',
      email: 'admin.a@swazei-pos.local',
      password: passwordHash,
      role: Role.MERCHANT_ADMIN,
      status: UserStatus.ACTIVE,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.INACTIVE },
    } as never);

    await expect(
      authService.login({
        email: 'admin.a@swazei-pos.local',
        password: 'Password123!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});

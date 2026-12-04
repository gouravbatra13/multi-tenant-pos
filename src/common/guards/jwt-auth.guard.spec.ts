import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { StoresService } from '../../stores/stores.service';
import { UsersService } from '../../users/users.service';
import { Role } from '../enums/role.enum';
import { MerchantStatus, UserStatus } from '../enums/status.enum';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: jest.Mocked<JwtService>;
  let configService: jest.Mocked<ConfigService>;
  let reflector: jest.Mocked<Reflector>;
  let usersService: jest.Mocked<UsersService>;
  let storesService: jest.Mocked<StoresService>;

  const makeContext = (authHeader?: string): { ctx: ExecutionContext; req: Record<string, unknown> } => {
    const req: Record<string, unknown> = {
      headers: authHeader ? { authorization: authHeader } : {},
    };
    const ctx = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
    return { ctx, req };
  };

  beforeEach(() => {
    jwtService = {
      verifyAsync: jest.fn(),
    } as unknown as jest.Mocked<JwtService>;

    configService = {
      get: jest.fn().mockReturnValue('test-secret'),
    } as unknown as jest.Mocked<ConfigService>;

    reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as jest.Mocked<Reflector>;

    usersService = {
      findByIdWithStores: jest.fn(),
    } as unknown as jest.Mocked<UsersService>;

    storesService = {
      findActiveByMerchant: jest.fn(),
      findActiveByIdsAndMerchant: jest.fn(),
    } as unknown as jest.Mocked<StoresService>;

    guard = new JwtAuthGuard(
      jwtService,
      configService,
      reflector,
      usersService,
      storesService,
    );
  });

  it('should allow @Public() routes without a token', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const { ctx } = makeContext();

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('should reject requests missing Bearer token with 401', async () => {
    const { ctx } = makeContext();

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should reject invalid or expired JWT tokens with 401', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const { ctx } = makeContext('Bearer invalid.token');

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should reject inactive user accounts with 401', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@test.local',
      role: Role.CASHIER,
      merchantId: 'merchant-a',
    });
    usersService.findByIdWithStores.mockResolvedValue({
      id: 'user-1',
      status: UserStatus.INACTIVE,
      role: Role.CASHIER,
    } as never);

    const { ctx } = makeContext('Bearer valid.token');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should reject users belonging to an inactive merchant with 401', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@test.local',
      role: Role.CASHIER,
      merchantId: 'merchant-a',
    });
    usersService.findByIdWithStores.mockResolvedValue({
      id: 'user-1',
      status: UserStatus.ACTIVE,
      role: Role.CASHIER,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.INACTIVE },
    } as never);

    const { ctx } = makeContext('Bearer valid.token');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('should attach assigned active stores for CASHIER', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'cashier@test.local',
      role: Role.CASHIER,
      merchantId: 'merchant-a',
    });
    usersService.findByIdWithStores.mockResolvedValue({
      id: 'user-1',
      name: 'Cashier A',
      email: 'cashier@test.local',
      status: UserStatus.ACTIVE,
      role: Role.CASHIER,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.ACTIVE },
      userStores: [{ storeId: 'store-a1' }],
    } as never);
    storesService.findActiveByIdsAndMerchant.mockResolvedValue([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
    ] as never);

    const { ctx, req } = makeContext('Bearer valid.token');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual({
      id: 'user-1',
      email: 'cashier@test.local',
      name: 'Cashier A',
      role: Role.CASHIER,
      merchantId: 'merchant-a',
      storeIds: ['store-a1'],
      stores: [{ id: 'store-a1', name: 'Alpha Flagship Store (A1)' }],
    });
  });

  it('should attach all active merchant stores for MERCHANT_ADMIN', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'admin-1',
      email: 'admin.a@test.local',
      role: Role.MERCHANT_ADMIN,
      merchantId: 'merchant-a',
    });
    usersService.findByIdWithStores.mockResolvedValue({
      id: 'admin-1',
      name: 'Admin A',
      email: 'admin.a@test.local',
      status: UserStatus.ACTIVE,
      role: Role.MERCHANT_ADMIN,
      merchantId: 'merchant-a',
      merchant: { id: 'merchant-a', status: MerchantStatus.ACTIVE },
      userStores: [],
    } as never);
    storesService.findActiveByMerchant.mockResolvedValue([
      { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
      { id: 'store-a2', name: 'Alpha Express Kiosk (A2)' },
    ] as never);

    const { ctx, req } = makeContext('Bearer valid.token');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user).toEqual({
      id: 'admin-1',
      email: 'admin.a@test.local',
      name: 'Admin A',
      role: Role.MERCHANT_ADMIN,
      merchantId: 'merchant-a',
      storeIds: ['store-a1', 'store-a2'],
      stores: [
        { id: 'store-a1', name: 'Alpha Flagship Store (A1)' },
        { id: 'store-a2', name: 'Alpha Express Kiosk (A2)' },
      ],
    });
  });
});

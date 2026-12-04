import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '../enums/role.enum';
import { StoreStatus } from '../enums/status.enum';
import { StoresService } from '../../stores/stores.service';
import { StoreAccessGuard } from './store-access.guard';

describe('StoreAccessGuard', () => {
  let guard: StoreAccessGuard;
  let storesService: jest.Mocked<StoresService>;

  const storeA1Id = '11111111-1111-4111-8111-111111111111';
  const storeA2Id = '22222222-2222-4222-8222-222222222222';
  const storeB1Id = '33333333-3333-4333-8333-333333333333';

  const makeContext = (
    user: unknown,
    storeId: string,
    method = 'GET',
  ): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params: { storeId },
          method,
        }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    storesService = {
      findById: jest.fn(),
    } as unknown as jest.Mocked<StoresService>;
    guard = new StoreAccessGuard(storesService);
  });

  it('should allow MERCHANT_ADMIN to access any store of their own merchant', async () => {
    storesService.findById.mockResolvedValue({
      id: storeA2Id,
      merchantId: 'merchant-a',
      status: StoreStatus.ACTIVE,
    } as never);

    const ctx = makeContext(
      {
        id: 'u1',
        role: Role.MERCHANT_ADMIN,
        merchantId: 'merchant-a',
        storeIds: [],
      },
      storeA2Id,
    );

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('should reject cross-tenant store access with 404 without leaking merchant info', async () => {
    storesService.findById.mockResolvedValue({
      id: storeB1Id,
      merchantId: 'merchant-b',
      status: StoreStatus.ACTIVE,
    } as never);

    const ctx = makeContext(
      {
        id: 'u1',
        role: Role.MERCHANT_ADMIN,
        merchantId: 'merchant-a',
        storeIds: [],
      },
      storeB1Id,
    );

    await expect(guard.canActivate(ctx)).rejects.toThrow(NotFoundException);
  });

  it('should reject CASHIER accessing an unassigned store of same merchant with 403', async () => {
    storesService.findById.mockResolvedValue({
      id: storeA2Id,
      merchantId: 'merchant-a',
      status: StoreStatus.ACTIVE,
    } as never);

    const ctx = makeContext(
      {
        id: 'u2',
        role: Role.CASHIER,
        merchantId: 'merchant-a',
        storeIds: [storeA1Id],
      },
      storeA2Id,
    );

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('should reject non-UUID storeId with 400', async () => {
    const ctx = makeContext(
      {
        id: 'u1',
        role: Role.MERCHANT_ADMIN,
        merchantId: 'merchant-a',
        storeIds: [],
      },
      'not-a-uuid',
    );

    await expect(guard.canActivate(ctx)).rejects.toThrow(BadRequestException);
  });

  it('should reject mutations on INACTIVE store while allowing GET sales history', async () => {
    storesService.findById.mockResolvedValue({
      id: storeA1Id,
      merchantId: 'merchant-a',
      status: StoreStatus.INACTIVE,
    } as never);

    const postCtx = makeContext(
      {
        id: 'u1',
        role: Role.MERCHANT_ADMIN,
        merchantId: 'merchant-a',
        storeIds: [storeA1Id],
      },
      storeA1Id,
      'POST',
    );
    await expect(guard.canActivate(postCtx)).rejects.toThrow(ForbiddenException);

    const getCtx = makeContext(
      {
        id: 'u1',
        role: Role.MERCHANT_ADMIN,
        merchantId: 'merchant-a',
        storeIds: [storeA1Id],
      },
      storeA1Id,
      'GET',
    );
    await expect(guard.canActivate(getCtx)).resolves.toBe(true);
  });
});

import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { Request } from 'express';
import { StoresService } from '../../stores/stores.service';
import { Role } from '../enums/role.enum';
import { StoreStatus } from '../enums/status.enum';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Injectable()
export class StoreAccessGuard implements CanActivate {
  constructor(private readonly storesService: StoresService) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<
      Request & { user?: AuthenticatedUser; storeMerchantId?: string }
    >();
    const user = request.user;
    const storeId = request.params?.storeId as string | undefined;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    if (!storeId || !isUUID(storeId)) {
      throw new BadRequestException('Invalid storeId parameter');
    }

    const store = await this.storesService.findById(storeId);

    if (user.role === Role.SUPER_ADMIN) {
      request.storeMerchantId = store.merchantId;
      return true;
    }

    if (!user.merchantId || store.merchantId !== user.merchantId) {
      throw new NotFoundException('Store not found');
    }

    // Inactive stores cannot accept new inventory mutations or sales,
    // while read-only sales history remains accessible.
    if (store.status !== StoreStatus.ACTIVE && request.method !== 'GET') {
      throw new ForbiddenException('Store is inactive');
    }

    if (user.role === Role.MERCHANT_ADMIN) {
      request.storeMerchantId = store.merchantId;
      return true;
    }

    if (!user.storeIds.includes(storeId)) {
      throw new ForbiddenException('You are not assigned to this store');
    }

    request.storeMerchantId = store.merchantId;
    return true;
  }
}

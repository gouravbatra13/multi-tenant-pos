import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { Role } from '../enums/role.enum';
import { MerchantStatus, UserStatus } from '../enums/status.enum';
import {
  AuthenticatedUser,
  JwtPayload,
  StoreSummary,
} from '../interfaces/authenticated-user.interface';
import { StoresService } from '../../stores/stores.service';
import { UsersService } from '../../users/users.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
    private readonly usersService: UsersService,
    private readonly storesService: StoresService,
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('Missing authentication token');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token');
    }

    const user = await this.usersService.findByIdWithStores(payload.sub);
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User account is inactive or not found');
    }

    if (user.role !== Role.SUPER_ADMIN) {
      if (!user.merchantId || !user.merchant || user.merchant.status !== MerchantStatus.ACTIVE) {
        throw new UnauthorizedException('Merchant account is inactive');
      }
    }

    const assignedStoreIds = (user.userStores ?? []).map((us) => us.storeId);
    const stores = await this.resolveUserStores(
      user.role,
      user.merchantId,
      assignedStoreIds,
    );

    request.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      merchantId: user.merchantId,
      storeIds: stores.map((s) => s.id),
      stores,
    };

    return true;
  }

  private async resolveUserStores(
    role: Role,
    merchantId: string | null,
    assignedStoreIds: string[],
  ): Promise<StoreSummary[]> {
    if (role === Role.SUPER_ADMIN || !merchantId) {
      return [];
    }

    const stores =
      role === Role.MERCHANT_ADMIN
        ? await this.storesService.findActiveByMerchant(merchantId)
        : await this.storesService.findActiveByIdsAndMerchant(
            assignedStoreIds,
            merchantId,
          );

    return stores.map((s) => ({ id: s.id, name: s.name }));
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return undefined;
    }
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' && token ? token : undefined;
  }
}

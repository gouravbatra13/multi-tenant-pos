import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Role } from '../common/enums/role.enum';
import { MerchantStatus, UserStatus } from '../common/enums/status.enum';
import {
  JwtPayload,
  StoreSummary,
} from '../common/interfaces/authenticated-user.interface';
import { StoresService } from '../stores/stores.service';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    merchantId: string | null;
    storeIds: string[];
    stores: StoreSummary[];
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly storesService: StoresService,
  ) { }

  /**
   * Login
   * @param loginDto 
   * @returns 
   */
  async login(loginDto: LoginDto): Promise<LoginResponse> {
    const user = await this.usersService.findByEmailWithPassword(loginDto.email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await bcrypt.compare(loginDto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('User account is inactive');
    }

    if (user.role !== Role.SUPER_ADMIN) {
      if (!user.merchantId || !user.merchant || user.merchant.status !== MerchantStatus.ACTIVE) {
        throw new UnauthorizedException('Merchant account is inactive');
      }
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      merchantId: user.merchantId,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    const stores = await this.resolveUserStores(
      user.role,
      user.merchantId,
      (user.userStores ?? []).map((us) => us.storeId),
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        merchantId: user.merchantId,
        storeIds: stores.map((s) => s.id),
        stores,
      },
    };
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
}

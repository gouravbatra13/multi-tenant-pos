import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { Role } from '../common/enums/role.enum';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateStoreDto } from './dto/create-store.dto';
import {
  StoreApiResponseDto,
  StoresListApiResponseDto,
} from './dto/store-response.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { StoresService } from './stores.service';

@ApiTags('Stores')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized', type: ApiErrorResponseDto })
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.MERCHANT_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a store under the merchant (or specified merchantId for SUPER_ADMIN)' })
  @ApiResponse({ status: 201, description: 'Store created', type: StoreApiResponseDto })
  @ApiResponse({ status: 400, description: 'Validation error', type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Merchant not found', type: ApiErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStoreDto,
  ) {
    return this.storesService.create(user, dto);
  }

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'List active stores accessible to the authenticated user' })
  @ApiResponse({
    status: 200,
    description: 'Accessible stores',
    type: StoresListApiResponseDto,
  })
  findAccessibleStores(@CurrentUser() user: AuthenticatedUser) {
    return this.storesService.findAccessibleStores(user);
  }

  @Get(':id')
  @Roles(Role.SUPER_ADMIN, Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'Get store details by ID' })
  @ApiResponse({ status: 200, description: 'Store details', type: StoreApiResponseDto })
  @ApiResponse({ status: 403, description: 'Not assigned to this store', type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Store not found', type: ApiErrorResponseDto })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.storesService.findOneForUser(user, id);
  }

  @Patch(':id')
  @Roles(Role.SUPER_ADMIN, Role.MERCHANT_ADMIN)
  @ApiOperation({ summary: 'Update store details or activate/deactivate store' })
  @ApiResponse({ status: 200, description: 'Store updated', type: StoreApiResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Store not found', type: ApiErrorResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoreDto,
  ) {
    return this.storesService.update(user, id, dto);
  }
}

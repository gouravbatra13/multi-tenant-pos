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
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { Role } from '../common/enums/role.enum';
import { StoreAccessGuard } from '../common/guards/store-access.guard';
import { CreateInventoryDto } from './dto/create-inventory.dto';
import {
  InventoryApiResponseDto,
  PaginatedInventoryApiResponseDto,
} from './dto/inventory-response.dto';
import { QueryInventoryDto } from './dto/query-inventory.dto';
import { UpdateInventoryDto } from './dto/update-inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized', type: ApiErrorResponseDto })
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId/inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post()
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Initialize inventory for a product in a store' })
  @ApiResponse({ status: 201, description: 'Inventory created', type: InventoryApiResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Store or product not found', type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Inventory already exists', type: ApiErrorResponseDto })
  create(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() dto: CreateInventoryDto,
  ) {
    return this.inventoryService.create(storeId, dto);
  }

  @Get()
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'List store inventory with product details (cached)' })
  @ApiResponse({ status: 200, description: 'Paginated store inventory', type: PaginatedInventoryApiResponseDto })
  findAll(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: QueryInventoryDto,
  ) {
    return this.inventoryService.findAll(storeId, query);
  }

  @Get(':productId')
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'Get store inventory for a specific product' })
  @ApiResponse({ status: 200, description: 'Store inventory record', type: InventoryApiResponseDto })
  @ApiResponse({ status: 404, description: 'Inventory or product not found', type: ApiErrorResponseDto })
  findOne(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.inventoryService.findOne(storeId, productId);
  }

  @Patch(':productId')
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER)
  @ApiOperation({ summary: 'Update store inventory quantity or apply adjustment' })
  @ApiResponse({ status: 200, description: 'Inventory updated', type: InventoryApiResponseDto })
  @ApiResponse({ status: 404, description: 'Inventory or product not found', type: ApiErrorResponseDto })
  @ApiResponse({ status: 422, description: 'Resulting inventory would be negative', type: ApiErrorResponseDto })
  update(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: UpdateInventoryDto,
  ) {
    return this.inventoryService.update(storeId, productId, dto);
  }
}

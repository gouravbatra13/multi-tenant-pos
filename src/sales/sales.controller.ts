import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../common/dto/api-response.dto';
import { Role } from '../common/enums/role.enum';
import { StoreAccessGuard } from '../common/guards/store-access.guard';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateSaleDto } from './dto/create-sale.dto';
import { QuerySalesDto } from './dto/query-sales.dto';
import {
  PaginatedSalesApiResponseDto,
  SaleApiResponseDto,
} from './dto/sale-response.dto';
import { SalesService } from './sales.service';

@ApiTags('Sales')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized', type: ApiErrorResponseDto })
@UseGuards(StoreAccessGuard)
@Controller('stores/:storeId/sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) { }

  @Post()
  @Roles(Role.CASHIER, Role.STORE_MANAGER, Role.MERCHANT_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a POS sale with inventory reservation and payment' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique key per logical sale request to prevent duplicate processing',
  })
  @ApiResponse({ status: 201, description: 'Sale processed (COMPLETED or FAILED)', type: SaleApiResponseDto })
  @ApiResponse({ status: 400, description: 'Missing Idempotency-Key or invalid payload', type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Store or product not found', type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Idempotency key conflict', type: ApiErrorResponseDto })
  @ApiResponse({ status: 422, description: 'Insufficient inventory or inactive product', type: ApiErrorResponseDto })
  createSale(
    @CurrentUser() user: AuthenticatedUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateSaleDto,
  ) {
    return this.salesService.createSale(user, storeId, idempotencyKey, dto);
  }

  @Get()
  @Roles(Role.CASHIER, Role.STORE_MANAGER, Role.MERCHANT_ADMIN)
  @ApiOperation({ summary: 'List sales for a store with filtering and pagination' })
  @ApiResponse({ status: 200, description: 'Paginated list of sales', type: PaginatedSalesApiResponseDto })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: QuerySalesDto,
  ) {
    return this.salesService.findAll(user, storeId, query);
  }

  @Get(':saleId')
  @Roles(Role.CASHIER, Role.STORE_MANAGER, Role.MERCHANT_ADMIN)
  @ApiOperation({ summary: 'Get sale details including items and payment status' })
  @ApiResponse({ status: 200, description: 'Sale details', type: SaleApiResponseDto })
  @ApiResponse({ status: 404, description: 'Sale not found', type: ApiErrorResponseDto })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('saleId', ParseUUIDPipe) saleId: string,
  ) {
    return this.salesService.findOne(user, storeId, saleId);
  }
}

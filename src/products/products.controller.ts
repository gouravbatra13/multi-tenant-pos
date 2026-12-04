import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { CreateProductDto } from './dto/create-product.dto';
import {
  PaginatedProductsApiResponseDto,
  ProductApiResponseDto,
} from './dto/product-response.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

@ApiTags('Products')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized', type: ApiErrorResponseDto })
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) { }

  @Post()
  @Roles(Role.MERCHANT_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new product for the authenticated merchant' })
  @ApiResponse({ status: 201, description: 'Product created', type: ProductApiResponseDto })
  @ApiResponse({ status: 400, description: 'Validation error', type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, description: 'Forbidden', type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Duplicate SKU', type: ApiErrorResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(user, dto);
  }

  @Get()
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'List products for the authenticated merchant' })
  @ApiResponse({ status: 200, description: 'Paginated product list', type: PaginatedProductsApiResponseDto })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryProductDto,
  ) {
    return this.productsService.findAll(user, query);
  }

  @Get(':id')
  @Roles(Role.MERCHANT_ADMIN, Role.STORE_MANAGER, Role.CASHIER)
  @ApiOperation({ summary: 'Get product details by ID' })
  @ApiResponse({ status: 200, description: 'Product details', type: ProductApiResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found', type: ApiErrorResponseDto })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.findOne(user, id);
  }

  @Patch(':id')
  @Roles(Role.MERCHANT_ADMIN)
  @ApiOperation({ summary: 'Update a product' })
  @ApiResponse({ status: 200, description: 'Product updated', type: ProductApiResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found', type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, description: 'Duplicate SKU', type: ApiErrorResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(user, id, dto);
  }

  @Delete(':id')
  @Roles(Role.MERCHANT_ADMIN)
  @ApiOperation({ summary: 'Deactivate (soft-delete) a product' })
  @ApiResponse({ status: 200, description: 'Product deactivated', type: ProductApiResponseDto })
  @ApiResponse({ status: 404, description: 'Product not found', type: ApiErrorResponseDto })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.remove(user, id);
  }
}

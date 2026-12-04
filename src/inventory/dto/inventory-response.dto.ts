import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/dto/api-response.dto';
import { ProductResponseDto } from '../../products/dto/product-response.dto';

export class InventoryResponseDto {
  @ApiProperty({ example: '44444444-4444-4444-8444-444444444444' })
  id!: string;

  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  storeId!: string;

  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  productId!: string;

  @ApiProperty({ example: 50 })
  quantity!: number;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  updatedAt!: Date;

  @ApiPropertyOptional({ type: ProductResponseDto })
  product?: ProductResponseDto;
}

export class InventoryApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: InventoryResponseDto })
  data!: InventoryResponseDto;
}

export class PaginatedInventoryApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: [InventoryResponseDto] })
  data!: InventoryResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

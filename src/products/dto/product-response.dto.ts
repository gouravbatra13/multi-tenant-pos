import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/dto/api-response.dto';
import { ProductStatus } from '../../common/enums/status.enum';

export class ProductResponseDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  merchantId!: string;

  @ApiProperty({ example: 'Arabica Espresso Beans 1kg' })
  name!: string;

  @ApiProperty({ example: 'ALPHA-COF-001' })
  sku!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Single-origin dark roast coffee beans',
  })
  description!: string | null;

  @ApiProperty({ example: 25.0 })
  price!: number;

  @ApiProperty({ enum: ProductStatus, example: ProductStatus.ACTIVE })
  status!: ProductStatus;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  updatedAt!: Date;
}

export class ProductApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: ProductResponseDto })
  data!: ProductResponseDto;
}

export class PaginatedProductsApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: [ProductResponseDto] })
  data!: ProductResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

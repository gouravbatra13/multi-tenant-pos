import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/dto/api-response.dto';
import { PaymentStatus, SaleStatus } from '../../common/enums/status.enum';

export class SaleItemResponseDto {
  @ApiProperty({ example: '55555555-5555-4555-8555-555555555555' })
  id!: string;

  @ApiProperty({ example: '66666666-6666-4666-8666-666666666666' })
  saleId!: string;

  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  productId!: string;

  @ApiProperty({ example: 'Arabica Espresso Beans 1kg' })
  productName!: string;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({ example: 25.0 })
  unitPrice!: number;

  @ApiProperty({ example: 50.0 })
  subtotal!: number;
}

export class PaymentResponseDto {
  @ApiProperty({ example: '77777777-7777-4777-8777-777777777777' })
  id!: string;

  @ApiProperty({ example: '66666666-6666-4666-8666-666666666666' })
  saleId!: string;

  @ApiProperty({ example: 'mock_payment_provider' })
  provider!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'MOCK-TXN-ABC123DEF456',
  })
  transactionReference!: string | null;

  @ApiProperty({ example: 50.0 })
  amount!: number;

  @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.SUCCESS })
  status!: PaymentStatus;

  @ApiPropertyOptional({
    type: Object,
    nullable: true,
    example: { outcome: 'APPROVED' },
  })
  response!: Record<string, unknown> | null;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-03T10:00:01.000Z' })
  updatedAt!: Date;
}

export class SaleResponseDto {
  @ApiProperty({ example: '66666666-6666-4666-8666-666666666666' })
  id!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  merchantId!: string;

  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  storeId!: string;

  @ApiProperty({ example: '88888888-8888-4888-8888-888888888888' })
  userId!: string;

  @ApiProperty({ example: 'SALE-1733220000000-A1B2C3' })
  saleNumber!: string;

  @ApiProperty({ example: 50.0 })
  subtotal!: number;

  @ApiProperty({ example: 50.0 })
  total!: number;

  @ApiProperty({ enum: SaleStatus, example: SaleStatus.COMPLETED })
  status!: SaleStatus;

  @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.SUCCESS })
  paymentStatus!: PaymentStatus;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-03T10:00:01.000Z' })
  updatedAt!: Date;

  @ApiProperty({ type: [SaleItemResponseDto] })
  items!: SaleItemResponseDto[];

  @ApiProperty({ type: [PaymentResponseDto] })
  payments!: PaymentResponseDto[];
}

export class SaleApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: SaleResponseDto })
  data!: SaleResponseDto;
}

export class PaginatedSalesApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: [SaleResponseDto] })
  data!: SaleResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

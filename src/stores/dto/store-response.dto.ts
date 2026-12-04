import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StoreStatus } from '../../common/enums/status.enum';

export class StoreResponseDto {
  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  merchantId!: string;

  @ApiProperty({ example: 'Alpha Flagship Store (A1)' })
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '100 MG Road, Bengaluru',
  })
  address!: string | null;

  @ApiProperty({ enum: StoreStatus, example: StoreStatus.ACTIVE })
  status!: StoreStatus;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
  updatedAt!: Date;
}

export class StoreApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: StoreResponseDto })
  data!: StoreResponseDto;
}

export class StoresListApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: [StoreResponseDto] })
  data!: StoreResponseDto[];
}

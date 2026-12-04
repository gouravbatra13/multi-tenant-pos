import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { StoreStatus } from '../../common/enums/status.enum';

export class CreateStoreDto {
  @ApiProperty({ example: 'Alpha Mall Store (A3)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional({ example: 'Phoenix Marketcity, Bengaluru' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({ enum: StoreStatus, default: StoreStatus.ACTIVE })
  @IsOptional()
  @IsEnum(StoreStatus)
  status?: StoreStatus;

  @ApiPropertyOptional({
    description: 'Target merchant ID (allowed only for SUPER_ADMIN)',
    example: '22222222-2222-4222-8222-222222222222',
  })
  @IsOptional()
  @IsUUID()
  merchantId?: string;
}

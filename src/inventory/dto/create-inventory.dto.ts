import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Min } from 'class-validator';

export class CreateInventoryDto {
  @ApiProperty({
    description: 'UUID of an existing merchant product returned by POST /api/v1/products',
    format: 'uuid',
  })
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 50, minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity!: number;
}

import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateInventoryDto {
  @ApiPropertyOptional({
    description: 'Set absolute inventory quantity (non-negative)',
    example: 100,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity?: number;

  @ApiPropertyOptional({
    description: 'Adjust inventory quantity by a positive or negative delta',
    example: -5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  adjustment?: number;
}

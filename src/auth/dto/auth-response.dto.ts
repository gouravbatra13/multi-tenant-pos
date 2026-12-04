import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../../common/enums/role.enum';

export class StoreSummaryDto {
  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ example: 'Alpha Flagship Store (A1)' })
  name!: string;
}

export class AuthUserDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Alpha Merchant Admin' })
  name!: string;

  @ApiProperty({ example: 'admin.a@swazei-pos.local' })
  email!: string;

  @ApiProperty({ enum: Role, example: Role.MERCHANT_ADMIN })
  role!: Role;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '22222222-2222-4222-8222-222222222222',
  })
  merchantId!: string | null;

  @ApiProperty({
    type: [String],
    example: ['33333333-3333-4333-8333-333333333333'],
  })
  storeIds!: string[];

  @ApiProperty({ type: [StoreSummaryDto] })
  stores!: StoreSummaryDto[];
}

export class LoginDataDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken!: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType!: string;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}

export class LoginApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: LoginDataDto })
  data!: LoginDataDto;
}

export class ProfileApiResponseDto {
  @ApiProperty({ example: true })
  success!: boolean;

  @ApiProperty({ type: AuthUserDto })
  data!: AuthUserDto;
}

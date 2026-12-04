import { Role } from '../enums/role.enum';

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  merchantId: string | null;
}

export interface StoreSummary {
  id: string;
  name: string;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  merchantId: string | null;
  storeIds: string[];
  stores?: StoreSummary[];
}

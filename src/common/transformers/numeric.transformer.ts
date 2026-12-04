import { ValueTransformer } from 'typeorm';

export class ColumnNumericTransformer implements ValueTransformer {
  to(data: number | null | undefined): number | null | undefined {
    return data;
  }

  from(data: string | number | null | undefined): number | null | undefined {
    if (data === null || data === undefined) {
      return data;
    }
    const parsed = typeof data === 'number' ? data : parseFloat(data);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
}

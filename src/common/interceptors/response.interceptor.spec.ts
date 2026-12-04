import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { ResponseInterceptor } from './response.interceptor';

describe('ResponseInterceptor', () => {
  let interceptor: ResponseInterceptor<unknown>;
  const mockContext = {} as ExecutionContext;

  beforeEach(() => {
    interceptor = new ResponseInterceptor();
  });

  it('should wrap a standard response object with success: true and data', async () => {
    const handler: CallHandler = {
      handle: () => of({ id: 'prod-1', name: 'Espresso' }),
    };

    const result = await lastValueFrom(interceptor.intercept(mockContext, handler));

    expect(result).toEqual({
      success: true,
      data: { id: 'prod-1', name: 'Espresso' },
    });
  });

  it('should preserve paginated { data, meta } structure with success: true', async () => {
    const handler: CallHandler = {
      handle: () =>
        of({
          data: [{ id: 'sale-1' }],
          meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
        }),
    };

    const result = await lastValueFrom(interceptor.intercept(mockContext, handler));

    expect(result).toEqual({
      success: true,
      data: [{ id: 'sale-1' }],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });
  });
});

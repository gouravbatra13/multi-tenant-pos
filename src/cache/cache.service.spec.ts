import { ConfigService } from '@nestjs/config';
import { CacheService } from './cache.service';

const mockRedisInstance = {
  on: jest.fn(),
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
  scan: jest.fn(),
  quit: jest.fn().mockResolvedValue('OK'),
  disconnect: jest.fn(),
};

jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => mockRedisInstance),
}));

describe('CacheService', () => {
  let service: CacheService;
  let configService: jest.Mocked<ConfigService>;
  let eventHandlers: Record<string, (...args: unknown[]) => void>;

  beforeEach(() => {
    jest.clearAllMocks();
    eventHandlers = {};
    mockRedisInstance.on.mockImplementation((event: string, cb: (...args: unknown[]) => void) => {
      eventHandlers[event] = cb;
      return mockRedisInstance;
    });

    configService = {
      get: jest.fn((key: string) => {
        if (key === 'CACHE_TTL_SECONDS') return 300;
        if (key === 'REDIS_HOST') return 'localhost';
        if (key === 'REDIS_PORT') return 6379;
        return undefined;
      }),
    } as unknown as jest.Mocked<ConfigService>;

    service = new CacheService(configService);
  });

  afterEach(async () => {
    if (service) {
      await service.onModuleDestroy();
    }
  });

  it('should gracefully degrade and return null when Redis is unavailable', async () => {
    await expect(service.get('any-key')).resolves.toBeNull();
    await expect(service.set('any-key', { ok: true })).resolves.toBeUndefined();
    await expect(service.del('any-key')).resolves.toBeUndefined();
    await expect(service.delByPattern('pos:*')).resolves.toBeUndefined();
    expect(mockRedisInstance.get).not.toHaveBeenCalled();
  });

  it('should read, write, and invalidate keys when Redis is ready', async () => {
    eventHandlers['ready']?.();
    mockRedisInstance.get.mockResolvedValue(JSON.stringify({ items: [1, 2] }));
    mockRedisInstance.scan.mockResolvedValue(['0', ['pos:merchant:m1:store:s1:inventory:p=1']]);

    const value = await service.get<{ items: number[] }>('pos:merchant:m1:store:s1:inventory:p=1');
    expect(value).toEqual({ items: [1, 2] });

    await service.set('key-1', { count: 5 });
    expect(mockRedisInstance.set).toHaveBeenCalledWith(
      'key-1',
      JSON.stringify({ count: 5 }),
      'EX',
      300,
    );

    await service.delByPattern('pos:merchant:m1:store:s1:inventory*');
    expect(mockRedisInstance.del).toHaveBeenCalledWith(
      'pos:merchant:m1:store:s1:inventory:p=1',
    );
  });

  it('should build merchant- and store-aware cache keys', () => {
    expect(service.buildStoreInventoryPrefix('m1', 's1')).toBe(
      'pos:merchant:m1:store:s1:inventory',
    );
    expect(service.buildMerchantInventoryPattern('m1')).toBe(
      'pos:merchant:m1:store:*:inventory*',
    );
    expect(service.buildStoreInventoryPattern('m1', 's1')).toBe(
      'pos:merchant:m1:store:s1:inventory*',
    );
  });
});

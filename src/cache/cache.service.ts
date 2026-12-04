import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly client: Redis | null = null;
  private readonly defaultTtlSeconds: number;
  private isRedisAvailable = false;

  constructor(private readonly configService: ConfigService) {
    this.defaultTtlSeconds =
      this.configService.get<number>('CACHE_TTL_SECONDS') ?? 300;

    const host = this.configService.get<string>('REDIS_HOST') ?? 'localhost';
    const port = this.configService.get<number>('REDIS_PORT') ?? 6379;

    this.client = new Redis({
      host,
      port,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      retryStrategy: (times) => {
        return Math.min(times * 500, 10000);
      },
    });

    this.client.on('ready', () => {
      this.isRedisAvailable = true;
      this.logger.log(`Connected to Redis at ${host}:${port}`);
    });

    this.client.on('error', (err) => {
      if (this.isRedisAvailable) {
        this.logger.warn(`Redis connection error: ${err.message}`);
      }
      this.isRedisAvailable = false;
    });

    this.client.on('close', () => {
      this.isRedisAvailable = false;
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      }
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client || !this.isRedisAvailable) {
      return null;
    }

    try {
      const value = await this.client.get(key);
      if (!value) {
        return null;
      }
      return JSON.parse(value) as T;
    } catch (err) {
      this.logger.warn(`Cache get failed for key "${key}": ${(err as Error).message}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    if (!this.client || !this.isRedisAvailable) {
      return;
    }

    try {
      const ttl = ttlSeconds ?? this.defaultTtlSeconds;
      await this.client.set(key, JSON.stringify(value), 'EX', ttl);
    } catch (err) {
      this.logger.warn(`Cache set failed for key "${key}": ${(err as Error).message}`);
    }
  }

  async del(key: string): Promise<void> {
    if (!this.client || !this.isRedisAvailable) {
      return;
    }

    try {
      await this.client.del(key);
    } catch (err) {
      this.logger.warn(`Cache del failed for key "${key}": ${(err as Error).message}`);
    }
  }

  async delByPattern(pattern: string): Promise<void> {
    if (!this.client || !this.isRedisAvailable) {
      return;
    }

    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(
          cursor,
          'MATCH',
          pattern,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } while (cursor !== '0');
    } catch (err) {
      this.logger.warn(
        `Cache pattern invalidation failed for "${pattern}": ${(err as Error).message}`,
      );
    }
  }

  buildStoreInventoryPrefix(merchantId: string, storeId: string): string {
    return `pos:merchant:${merchantId}:store:${storeId}:inventory`;
  }

  buildMerchantInventoryPattern(merchantId: string): string {
    return `pos:merchant:${merchantId}:store:*:inventory*`;
  }

  buildStoreInventoryPattern(merchantId: string, storeId: string): string {
    return `pos:merchant:${merchantId}:store:${storeId}:inventory*`;
  }
}

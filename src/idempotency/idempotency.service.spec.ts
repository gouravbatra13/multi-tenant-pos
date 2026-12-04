import { ConflictException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { IdempotencyStatus } from '../common/enums/status.enum';
import { IdempotencyRecord } from './entities/idempotency-record.entity';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService', () => {
  let service: IdempotencyService;
  let repository: jest.Mocked<Repository<IdempotencyRecord>>;

  beforeEach(() => {
    repository = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as unknown as jest.Mocked<Repository<IdempotencyRecord>>;

    service = new IdempotencyService(repository);
  });

  it('should compute deterministic SHA-256 request hashes', () => {
    const h1 = service.computeRequestHash({ storeId: 's1', items: [{ productId: 'p1', quantity: 2 }] });
    const h2 = service.computeRequestHash({ storeId: 's1', items: [{ productId: 'p1', quantity: 2 }] });
    const h3 = service.computeRequestHash({ storeId: 's1', items: [{ productId: 'p1', quantity: 3 }] });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(64);
  });

  it('should return cached response when duplicate key is COMPLETED with matching hash', async () => {
    const uniqueErr = new QueryFailedError('INSERT', [], { code: '23505' } as never);
    repository.save.mockRejectedValue(uniqueErr);
    repository.findOne.mockResolvedValue({
      id: 'idem-1',
      requestHash: 'hash-abc',
      status: IdempotencyStatus.COMPLETED,
      response: { id: 'sale-1', status: 'COMPLETED' },
    } as unknown as IdempotencyRecord);

    const result = await service.acquire('m1', 's1', 'key-1', 'hash-abc');

    expect(result).toEqual({
      action: 'RETURN_CACHED',
      response: { id: 'sale-1', status: 'COMPLETED' },
    });
  });

  it('should throw 409 Conflict when duplicate key has a different payload hash', async () => {
    const uniqueErr = new QueryFailedError('INSERT', [], { code: '23505' } as never);
    repository.save.mockRejectedValue(uniqueErr);
    repository.findOne.mockResolvedValue({
      id: 'idem-1',
      requestHash: 'hash-original',
      status: IdempotencyStatus.COMPLETED,
      response: { id: 'sale-1' },
    } as unknown as IdempotencyRecord);

    await expect(
      service.acquire('m1', 's1', 'key-1', 'hash-different'),
    ).rejects.toThrow(ConflictException);
  });
});

import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { QueryFailedError, Repository } from 'typeorm';
import { IdempotencyStatus } from '../common/enums/status.enum';
import { IdempotencyRecord } from './entities/idempotency-record.entity';

export type AcquireIdempotencyResult =
  | { action: 'PROCEED'; record: IdempotencyRecord }
  | { action: 'RETURN_CACHED'; response: Record<string, unknown> };

@Injectable()
export class IdempotencyService {
  constructor(
    @InjectRepository(IdempotencyRecord)
    private readonly repository: Repository<IdempotencyRecord>,
  ) { }

  computeRequestHash(payload: unknown): string {
    const serialized = JSON.stringify(payload);
    return createHash('sha256').update(serialized).digest('hex');
  }

  async acquire(
    merchantId: string,
    storeId: string,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<AcquireIdempotencyResult> {
    try {
      const record = this.repository.create({
        merchantId,
        storeId,
        idempotencyKey,
        requestHash,
        status: IdempotencyStatus.IN_PROGRESS,
        response: null,
      });
      const saved = await this.repository.save(record);
      return { action: 'PROCEED', record: saved };
    } catch (error) {
      if (!this.isUniqueViolation(error)) {
        throw error;
      }

      const existing = await this.repository.findOne({
        where: { merchantId, storeId, idempotencyKey },
      });

      if (!existing) {
        throw new ConflictException('Idempotency conflict, please retry');
      }

      if (existing.requestHash !== requestHash) {
        throw new ConflictException(
          'Idempotency-Key has already been used with a different request payload',
        );
      }

      if (existing.status === IdempotencyStatus.COMPLETED && existing.response) {
        return { action: 'RETURN_CACHED', response: existing.response };
      }

      if (existing.status === IdempotencyStatus.IN_PROGRESS) {
        throw new ConflictException(
          'A request with this Idempotency-Key is already in progress',
        );
      }

      if (existing.status === IdempotencyStatus.FAILED) {
        if (existing.response) {
          return { action: 'RETURN_CACHED', response: existing.response };
        }

        const updateResult = await this.repository
          .createQueryBuilder()
          .update(IdempotencyRecord)
          .set({ status: IdempotencyStatus.IN_PROGRESS })
          .where('id = :id AND status = :failedStatus', {
            id: existing.id,
            failedStatus: IdempotencyStatus.FAILED,
          })
          .execute();

        if ((updateResult.affected ?? 0) === 0) {
          throw new ConflictException(
            'A request with this Idempotency-Key is already in progress',
          );
        }

        existing.status = IdempotencyStatus.IN_PROGRESS;
        return { action: 'PROCEED', record: existing };
      }

      throw new ConflictException('Unable to process idempotent request');
    }
  }

  async markCompleted(
    recordId: string,
    response: Record<string, unknown>,
  ): Promise<void> {
    await this.repository.update(recordId, {
      status: IdempotencyStatus.COMPLETED,
      response: response as never,
    });
  }

  async markFailed(
    recordId: string,
    response: Record<string, unknown> | null = null,
  ): Promise<void> {
    await this.repository.update(recordId, {
      status: IdempotencyStatus.FAILED,
      response: response as never,
    });
  }

  private isUniqueViolation(error: unknown): boolean {
    if (error instanceof QueryFailedError) {
      const driverError = error.driverError as { code?: string } | undefined;
      return driverError?.code === '23505';
    }
    return false;
  }
}

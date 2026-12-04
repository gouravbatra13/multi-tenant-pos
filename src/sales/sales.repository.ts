import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QuerySalesDto } from './dto/query-sales.dto';
import { Sale } from './entities/sale.entity';

@Injectable()
export class SalesRepository {
  constructor(
    @InjectRepository(Sale)
    private readonly repository: Repository<Sale>,
  ) { }

  async findByIdWithDetails(
    saleId: string,
    merchantId: string,
    storeId: string,
  ): Promise<Sale | null> {
    return this.repository.findOne({
      where: { id: saleId, merchantId, storeId },
      relations: ['items', 'payments'],
    });
  }

  async findAllByStore(
    merchantId: string,
    storeId: string,
    query: QuerySalesDto,
  ): Promise<{ items: Sale[]; total: number }> {
    const {
      page = 1,
      limit = 20,
      status,
      paymentStatus,
      startDate,
      endDate,
      search,
      sortOrder = 'DESC',
    } = query;

    const qb = this.repository
      .createQueryBuilder('sale')
      .leftJoinAndSelect('sale.items', 'items')
      .leftJoinAndSelect('sale.payments', 'payments')
      .where('sale.merchantId = :merchantId', { merchantId })
      .andWhere('sale.storeId = :storeId', { storeId });

    if (status) {
      qb.andWhere('sale.status = :status', { status });
    }

    if (paymentStatus) {
      qb.andWhere('sale.paymentStatus = :paymentStatus', { paymentStatus });
    }

    if (startDate) {
      qb.andWhere('sale.createdAt >= :startDate', {
        startDate: new Date(startDate),
      });
    }

    if (endDate) {
      qb.andWhere('sale.createdAt <= :endDate', {
        endDate: new Date(endDate),
      });
    }

    if (search) {
      qb.andWhere('LOWER(sale.saleNumber) LIKE LOWER(:search)', {
        search: `%${search}%`,
      });
    }

    qb.orderBy('sale.createdAt', sortOrder)
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();
    return { items, total };
  }
}

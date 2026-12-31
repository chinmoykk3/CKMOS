import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  buildSequenceScopeKey,
  computeCardValidUntilIso,
  formatAllottedId,
  holderTypeToCardSegment,
  type IdCardHolderType,
  type IdPrefix,
} from './id-generator';

export interface IdCardRow {
  id: string;
  cardNumber: string;
  holderType: string;
  holderId: string;
  holderCode: string;
  holderName: string;
  holderEmail: string;
  departmentCode: string;
  designationOrProgramme: string;
  status: string;
  issuedAt: Date;
  validUntil: Date | string;
}

export interface SerializedIdCard {
  id: string;
  cardNumber: string;
  holderType: IdCardHolderType;
  holderId: string;
  holderCode: string;
  holderName: string;
  holderEmail: string;
  departmentCode: string;
  designationOrProgramme: string;
  status: 'ACTIVE' | 'REPLACED' | 'REVOKED';
  issuedAt: string;
  validUntil: string;
}

export function serializeIdCard(r: IdCardRow): SerializedIdCard {
  return {
    id: r.id,
    cardNumber: r.cardNumber,
    holderType: r.holderType as IdCardHolderType,
    holderId: r.holderId,
    holderCode: r.holderCode,
    holderName: r.holderName,
    holderEmail: r.holderEmail,
    departmentCode: r.departmentCode,
    designationOrProgramme: r.designationOrProgramme,
    status: r.status as SerializedIdCard['status'],
    issuedAt: r.issuedAt instanceof Date ? r.issuedAt.toISOString() : String(r.issuedAt),
    validUntil:
      r.validUntil instanceof Date
        ? r.validUntil.toISOString().slice(0, 10)
        : String(r.validUntil).slice(0, 10),
  };
}

export interface IssueIdCardInput {
  holderType: IdCardHolderType;
  holderId: string;
  holderCode: string;
  holderName: string;
  holderEmail: string;
  departmentCode: string;
  designationOrProgramme: string;
}

@Injectable()
export class IdCardService {
  /**
   * Atomically increments the tenant-scoped sequence counter inside the active RLS transaction
   * and returns the next collision-free ID (e.g. STU26-CSE-0001, HOD26-ECE-0002).
   */
  async nextAllottedId(
    tx: Prisma.TransactionClient,
    tenantId: string,
    prefix: IdPrefix,
    segment: string,
    year = new Date().getUTCFullYear(),
  ): Promise<string> {
    const startSeq = await this.reserveAllottedIdRange(tx, tenantId, prefix, segment, 1, year);
    const yy = String(year).slice(-2);
    return formatAllottedId(prefix, yy, segment, startSeq);
  }

  /**
   * Atomically reserves `count` consecutive sequence numbers for a prefix+year+segment
   * in a single query and returns the first allocated sequence number.
   */
  async reserveAllottedIdRange(
    tx: Prisma.TransactionClient,
    tenantId: string,
    prefix: IdPrefix,
    segment: string,
    count: number,
    year = new Date().getUTCFullYear(),
  ): Promise<number> {
    const safeCount = Math.max(1, Math.floor(count));
    const yy = String(year).slice(-2);
    const scopeKey = buildSequenceScopeKey(prefix, yy, segment);
    const rows = await tx.$queryRawUnsafe<Array<{ lastValue: number }>>(
      `INSERT INTO "IdSequence" ("tenantId", "scopeKey", "lastValue", "updatedAt")
       VALUES ($1, $2, $3, now())
       ON CONFLICT ("tenantId", "scopeKey")
       DO UPDATE SET "lastValue" = "IdSequence"."lastValue" + $3, "updatedAt" = now()
       RETURNING "lastValue"`,
      tenantId,
      scopeKey,
      safeCount,
    );
    return Number(rows[0].lastValue) - safeCount + 1;
  }

  /**
   * Automatically marks any existing ACTIVE ID card for this holder as REPLACED
   * and issues a brand-new numbered digital ID card.
   */
  async issueIdCard(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: IssueIdCardInput,
    issuedById?: string,
  ): Promise<SerializedIdCard> {
    await tx.$queryRawUnsafe(
      `UPDATE "IdCard"
       SET "status" = 'REPLACED'
       WHERE "tenantId" = $1 AND "holderType" = $2 AND "holderId" = $3 AND "status" = 'ACTIVE'`,
      tenantId,
      input.holderType,
      input.holderId,
    );

    const cardNumber = await this.nextAllottedId(
      tx,
      tenantId,
      'IDC',
      holderTypeToCardSegment(input.holderType),
    );
    const validUntil = computeCardValidUntilIso(input.holderType);

    const inserted = await tx.$queryRawUnsafe<IdCardRow[]>(
      `INSERT INTO "IdCard" (
        "tenantId","cardNumber","holderType","holderId","holderCode",
        "holderName","holderEmail","departmentCode","designationOrProgramme",
        "status","validUntil","issuedById"
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE',$10::date,$11)
      RETURNING "id","cardNumber","holderType","holderId","holderCode",
                "holderName","holderEmail","departmentCode","designationOrProgramme",
                "status","issuedAt","validUntil"`,
      tenantId,
      cardNumber,
      input.holderType,
      input.holderId,
      input.holderCode.trim(),
      input.holderName.trim(),
      input.holderEmail.trim().toLowerCase(),
      input.departmentCode.trim().toUpperCase(),
      input.designationOrProgramme.trim(),
      validUntil,
      issuedById ?? null,
    );

    return serializeIdCard(inserted[0]);
  }

  /**
   * Bulk-issues digital ID cards for holders who do NOT currently have an ACTIVE card.
   * Reserves sequence ranges per holderType in O(1) queries and inserts in bounded chunks
   * so publishing 1,000+ cards finishes quickly inside a single tenant transaction.
   */
  async issueIdCardsBulk(
    tx: Prisma.TransactionClient,
    tenantId: string,
    inputs: IssueIdCardInput[],
    issuedById?: string,
    sampleLimit = 10,
  ): Promise<{ issuedCount: number; sampleCards: SerializedIdCard[] }> {
    if (inputs.length === 0) {
      return { issuedCount: 0, sampleCards: [] };
    }

    const now = new Date();
    const yy = String(now.getUTCFullYear()).slice(-2);
    const byType = new Map<IdCardHolderType, IssueIdCardInput[]>();
    for (const item of inputs) {
      const list = byType.get(item.holderType) ?? [];
      list.push(item);
      byType.set(item.holderType, list);
    }

    const CHUNK_SIZE = 200;
    let issuedCount = 0;
    const sampleCards: SerializedIdCard[] = [];

    for (const [holderType, group] of byType.entries()) {
      const segment = holderTypeToCardSegment(holderType);
      const startSeq = await this.reserveAllottedIdRange(
        tx,
        tenantId,
        'IDC',
        segment,
        group.length,
        now.getUTCFullYear(),
      );
      const validUntil = computeCardValidUntilIso(holderType, now);

      for (let offset = 0; offset < group.length; offset += CHUNK_SIZE) {
        const chunk = group.slice(offset, offset + CHUNK_SIZE);
        const valuesSql: string[] = [];
        const params: unknown[] = [];

        chunk.forEach((item, idx) => {
          const cardNumber = formatAllottedId('IDC', yy, segment, startSeq + offset + idx);
          const base = params.length;
          params.push(
            tenantId,
            cardNumber,
            item.holderType,
            item.holderId,
            item.holderCode.trim(),
            item.holderName.trim(),
            item.holderEmail.trim().toLowerCase(),
            item.departmentCode.trim().toUpperCase(),
            item.designationOrProgramme.trim(),
            validUntil,
            issuedById ?? null,
          );
          valuesSql.push(
            `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},'ACTIVE',$${base + 10}::date,$${base + 11})`,
          );
        });

        const inserted = await tx.$queryRawUnsafe<IdCardRow[]>(
          `INSERT INTO "IdCard" (
            "tenantId","cardNumber","holderType","holderId","holderCode",
            "holderName","holderEmail","departmentCode","designationOrProgramme",
            "status","validUntil","issuedById"
          ) VALUES ${valuesSql.join(',')}
          RETURNING "id","cardNumber","holderType","holderId","holderCode",
                    "holderName","holderEmail","departmentCode","designationOrProgramme",
                    "status","issuedAt","validUntil"`,
          ...params,
        );

        issuedCount += inserted.length;
        for (const row of inserted) {
          if (sampleCards.length < sampleLimit) {
            sampleCards.push(serializeIdCard(row));
          }
        }
      }
    }

    return { issuedCount, sampleCards };
  }
}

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
    const yy = String(year).slice(-2);
    const scopeKey = buildSequenceScopeKey(prefix, yy, segment);
    const rows = await tx.$queryRawUnsafe<Array<{ lastValue: number }>>(
      `INSERT INTO "IdSequence" ("tenantId", "scopeKey", "lastValue", "updatedAt")
       VALUES ($1, $2, 1, now())
       ON CONFLICT ("tenantId", "scopeKey")
       DO UPDATE SET "lastValue" = "IdSequence"."lastValue" + 1, "updatedAt" = now()
       RETURNING "lastValue"`,
      tenantId,
      scopeKey,
    );
    return formatAllottedId(prefix, yy, segment, Number(rows[0].lastValue));
  }

  /**
   * Automatically marks any existing ACTIVE ID card for this holder as REPLACED
   * and issues a brand-new numbered digital ID card.
   */
  async issueIdCard(
    tx: Prisma.TransactionClient,
    tenantId: string,
    input: {
      holderType: IdCardHolderType;
      holderId: string;
      holderCode: string;
      holderName: string;
      holderEmail: string;
      departmentCode: string;
      designationOrProgramme: string;
    },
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
}

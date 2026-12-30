import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiQuery, ApiTags } from '@nestjs/swagger';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { Request } from 'express';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  canIssueBook,
  computeDueDateIso,
  computeLibraryFinePaise,
  computeOverdueDays,
  DEFAULT_LOAN_DAYS,
} from './library.rules';

class AddBookDto {
  @ApiProperty({ example: '978-0-262-03384-8' })
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  isbn!: string;

  @ApiProperty({ example: 'Introduction to Algorithms' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ example: 'Cormen, Leiserson, Rivest, Stein' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  author!: string;

  @ApiProperty({ example: 'CS', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;

  @ApiProperty({ example: 'A-12-3', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  shelfCode?: string;

  @ApiProperty({ example: 5 })
  @IsInt()
  @Min(1)
  @Max(500)
  totalCopies!: number;
}

class IssueLoanDto {
  @IsString()
  bookId!: string;

  @IsEmail()
  borrowerEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  borrowerName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  borrowerRef?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  loanDays?: number;
}

interface BookRow {
  id: string;
  isbn: string;
  title: string;
  author: string;
  category: string;
  shelfCode: string | null;
  totalCopies: number;
  availableCopies: number;
  createdAt: Date;
}

interface LoanRow {
  id: string;
  bookId: string;
  bookTitle: string;
  bookIsbn: string;
  borrowerEmail: string;
  borrowerName: string;
  borrowerRef: string | null;
  status: string;
  issuedAt: Date;
  dueDate: Date | string;
  returnedAt: Date | null;
  finePaise: bigint | string | number;
}

function toIsoDay(val: Date | string): string {
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

function serializeBook(r: BookRow) {
  return {
    id: r.id,
    isbn: r.isbn,
    title: r.title,
    author: r.author,
    category: r.category,
    shelfCode: r.shelfCode,
    totalCopies: Number(r.totalCopies),
    availableCopies: Number(r.availableCopies),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  };
}

function serializeLoan(r: LoanRow, currency: string) {
  const dueIso = toIsoDay(r.dueDate);
  const refIso = r.returnedAt instanceof Date
    ? r.returnedAt.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const overdueDays = r.status === 'ISSUED' ? computeOverdueDays(dueIso, refIso) : 0;
  const finePaiseBig = BigInt(r.finePaise ?? 0);
  const estimatedFinePaise =
    r.status === 'ISSUED' ? computeLibraryFinePaise(dueIso, refIso) : finePaiseBig;

  return {
    id: r.id,
    bookId: r.bookId,
    bookTitle: r.bookTitle,
    bookIsbn: r.bookIsbn,
    borrowerEmail: r.borrowerEmail,
    borrowerName: r.borrowerName,
    borrowerRef: r.borrowerRef,
    status: r.status as 'ISSUED' | 'RETURNED',
    issuedAt: r.issuedAt instanceof Date ? r.issuedAt.toISOString() : String(r.issuedAt),
    dueDate: dueIso,
    returnedAt: r.returnedAt instanceof Date ? r.returnedAt.toISOString() : null,
    overdueDays,
    finePaise: estimatedFinePaise.toString(),
    displayFine: formatMinorUnits(estimatedFinePaise, currency),
  };
}

@ApiTags('library')
@ApiBearerAuth()
@Controller('library')
export class LibraryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private assertLibraryAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'LIBRARY_ADMIN_REQUIRED',
        message: 'Catalog management and loan circulation are restricted to administrators.',
      });
    }
  }

  @Get('books')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listBooks(
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['"tenantId" = $1'];
      const params: unknown[] = [tenant.id];

      if (category?.trim() && category.trim().toUpperCase() !== 'ALL') {
        params.push(category.trim().toUpperCase());
        clauses.push(`upper("category") = $${params.length}`);
      }
      if (q?.trim()) {
        params.push(`%${q.trim().toLowerCase()}%`);
        const idx = params.length;
        clauses.push(
          `(lower("title") LIKE $${idx} OR lower("author") LIKE $${idx} OR lower("isbn") LIKE $${idx})`,
        );
      }

      const rows = await tx.$queryRawUnsafe<BookRow[]>(
        `SELECT "id","isbn","title","author","category","shelfCode","totalCopies","availableCopies","createdAt"
         FROM "LibraryBook"
         WHERE ${clauses.join(' AND ')}
         ORDER BY "title" ASC
         LIMIT 200`,
        ...params,
      );
      return { data: rows.map(serializeBook) };
    });
  }

  @Post('books')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async addBook(
    @Body() dto: AddBookDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertLibraryAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const cleanIsbn = dto.isbn.trim().toUpperCase();
    const category = (dto.category || 'GENERAL').trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "LibraryBook" WHERE "tenantId" = $1 AND "isbn" = $2 LIMIT 1`,
        tenant.id,
        cleanIsbn,
      );
      if (dup.length > 0) {
        throw new ConflictException({
          code: 'DUPLICATE_ISBN',
          message: `Book with ISBN ${cleanIsbn} already exists in this catalog.`,
        });
      }

      const rows = await tx.$queryRawUnsafe<BookRow[]>(
        `INSERT INTO "LibraryBook" ("tenantId","isbn","title","author","category","shelfCode","totalCopies","availableCopies")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
         RETURNING "id","isbn","title","author","category","shelfCode","totalCopies","availableCopies","createdAt"`,
        tenant.id,
        cleanIsbn,
        dto.title.trim(),
        dto.author.trim(),
        category,
        dto.shelfCode?.trim() || null,
        dto.totalCopies,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'LIBRARY_BOOK_ADDED',
        entityType: 'LibraryBook',
        entityId: rows[0].id,
        metadata: { isbn: cleanIsbn, totalCopies: dto.totalCopies },
        requestId: req.requestId,
      });

      return serializeBook(rows[0]);
    });
  }

  @Get('loans')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listLoans(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('status') statusRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const currency = tenant.settings?.currency ?? 'INR';
    const statusFilter = statusRaw?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['l."tenantId" = $1'];
      const params: unknown[] = [tenant.id];

      if (statusFilter && statusFilter !== 'ALL') {
        params.push(statusFilter);
        clauses.push(`l."status" = $${params.length}`);
      }
      if (actor && tier !== 'admin') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower(l."borrowerEmail") = $${params.length}`);
      }

      const rows = await tx.$queryRawUnsafe<LoanRow[]>(
        `SELECT l."id",l."bookId",b."title" AS "bookTitle",b."isbn" AS "bookIsbn",
                l."borrowerEmail",l."borrowerName",l."borrowerRef",l."status",
                l."issuedAt",l."dueDate",l."returnedAt",l."finePaise"
         FROM "LibraryLoan" l
         JOIN "LibraryBook" b ON b."id" = l."bookId"
         WHERE ${clauses.join(' AND ')}
         ORDER BY l."issuedAt" DESC
         LIMIT 200`,
        ...params,
      );
      return { data: rows.map((r) => serializeLoan(r, currency)), scope: tier };
    });
  }

  @Post('loans/issue')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async issueLoan(
    @Body() dto: IssueLoanDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertLibraryAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const todayIso = new Date().toISOString().slice(0, 10);
    const dueDateIso = computeDueDateIso(todayIso, dto.loanDays ?? DEFAULT_LOAN_DAYS);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const bookRows = await tx.$queryRawUnsafe<BookRow[]>(
        `SELECT "id","isbn","title","author","category","shelfCode","totalCopies","availableCopies","createdAt"
         FROM "LibraryBook"
         WHERE "tenantId" = $1 AND "id" = $2
         LIMIT 1`,
        tenant.id,
        dto.bookId,
      );
      const book = bookRows[0];
      if (!book) {
        throw new NotFoundException({ code: 'BOOK_NOT_FOUND', message: 'Book was not found in this catalog.' });
      }
      if (!canIssueBook(Number(book.availableCopies))) {
        throw new BadRequestException({ code: 'NO_COPIES_AVAILABLE', message: 'All copies of this book are currently issued.' });
      }

      const decremented = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `UPDATE "LibraryBook"
         SET "availableCopies" = "availableCopies" - 1, "updatedAt" = now()
         WHERE "tenantId" = $1 AND "id" = $2 AND "availableCopies" > 0
         RETURNING "id"`,
        tenant.id,
        book.id,
      );
      if (decremented.length === 0) {
        throw new BadRequestException({ code: 'NO_COPIES_AVAILABLE', message: 'All copies of this book are currently issued.' });
      }

      const inserted = await tx.$queryRawUnsafe<LoanRow[]>(
        `INSERT INTO "LibraryLoan" ("tenantId","bookId","borrowerEmail","borrowerName","borrowerRef","status","dueDate")
         VALUES ($1,$2,$3,$4,$5,'ISSUED',$6::date)
         RETURNING "id","bookId",''::text AS "bookTitle",''::text AS "bookIsbn",
                   "borrowerEmail","borrowerName","borrowerRef","status",
                   "issuedAt","dueDate","returnedAt","finePaise"`,
        tenant.id,
        book.id,
        dto.borrowerEmail.trim().toLowerCase(),
        dto.borrowerName.trim(),
        dto.borrowerRef?.trim() || null,
        dueDateIso,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'LIBRARY_LOAN_ISSUED',
        entityType: 'LibraryLoan',
        entityId: inserted[0].id,
        metadata: { bookId: book.id, isbn: book.isbn, dueDate: dueDateIso },
        requestId: req.requestId,
      });

      return serializeLoan({ ...inserted[0], bookTitle: book.title, bookIsbn: book.isbn }, currency);
    });
  }

  @Post('loans/:id/return')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async returnLoan(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertLibraryAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const todayIso = new Date().toISOString().slice(0, 10);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const loanRows = await tx.$queryRawUnsafe<LoanRow[]>(
        `SELECT l."id",l."bookId",b."title" AS "bookTitle",b."isbn" AS "bookIsbn",
                l."borrowerEmail",l."borrowerName",l."borrowerRef",l."status",
                l."issuedAt",l."dueDate",l."returnedAt",l."finePaise"
         FROM "LibraryLoan" l
         JOIN "LibraryBook" b ON b."id" = l."bookId"
         WHERE l."tenantId" = $1 AND l."id" = $2
         LIMIT 1`,
        tenant.id,
        id,
      );
      const loan = loanRows[0];
      if (!loan) {
        throw new NotFoundException({ code: 'LOAN_NOT_FOUND', message: 'Library loan was not found.' });
      }
      if (loan.status === 'RETURNED') {
        throw new BadRequestException({ code: 'LOAN_ALREADY_RETURNED', message: 'This loan has already been returned.' });
      }

      const finePaise = computeLibraryFinePaise(toIsoDay(loan.dueDate), todayIso);
      const updated = await tx.$queryRawUnsafe<LoanRow[]>(
        `UPDATE "LibraryLoan"
         SET "status" = 'RETURNED', "returnedAt" = now(), "finePaise" = $3::bigint
         WHERE "tenantId" = $1 AND "id" = $2
         RETURNING "id","bookId",''::text AS "bookTitle",''::text AS "bookIsbn",
                   "borrowerEmail","borrowerName","borrowerRef","status",
                   "issuedAt","dueDate","returnedAt","finePaise"`,
        tenant.id,
        id,
        finePaise.toString(),
      );

      await tx.$queryRawUnsafe(
        `UPDATE "LibraryBook"
         SET "availableCopies" = LEAST("totalCopies", "availableCopies" + 1), "updatedAt" = now()
         WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        loan.bookId,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'LIBRARY_LOAN_RETURNED',
        entityType: 'LibraryLoan',
        entityId: id,
        metadata: { finePaise: finePaise.toString(), isbn: loan.bookIsbn },
        requestId: req.requestId,
      });

      return serializeLoan({ ...updated[0], bookTitle: loan.bookTitle, bookIsbn: loan.bookIsbn }, currency);
    });
  }
}

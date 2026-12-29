import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateExamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courseOfferingId!: string;

  @ApiProperty({ example: 'Mid-Semester Exam' })
  @IsString()
  @MinLength(2)
  title!: string;

  @ApiProperty({ example: '2026-10-20' })
  @IsDateString()
  examDate!: string;

  @ApiProperty({ example: 100 })
  @IsNumber()
  @Min(1)
  maxMarks!: number;
}

export class MarksEntryItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiProperty({ example: 84.5 })
  @IsNumber()
  @Min(0)
  marksObtained!: number;
}

export class SubmitMarksBatchDto {
  @ApiProperty({ type: [MarksEntryItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => MarksEntryItemDto)
  entries!: MarksEntryItemDto[];
}

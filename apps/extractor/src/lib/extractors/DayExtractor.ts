import { BaseExtractor, DateId, FileData, FileOuput } from './BaseExtractor';

export class DayDateId extends DateId {
  public month: number;
  public day: number;

  constructor(year: number, month: number, day: number) {
    super(year);
    this.month = month;
    this.day = day;
  }

  static fromText(text: string): DateId {
    const [year, month, day] = text.split(/[-_]/).map((x) => parseInt(x));
    return new DayDateId(year, month, day);
  }

  valueOf(): number {
    return this.year * 10000 + this.month * 100 + this.day;
  }

  toString(): string {
    return `${this.year}-${String(this.month).padStart(2, '0')}-${String(
      this.day
    ).padStart(2, '0')}`;
  }

  toPeriodFilter(): Record<string, number> {
    // La info diaria es provisional y sobrescribe las filas del mes en curso
    return { year: this.year, month: this.month };
  }
}

export abstract class DayExtractor extends BaseExtractor {
  async resolveIdFromText(text: string): Promise<DateId> {
    return DayDateId.fromText(text);
  }

  abstract download(dateId: DayDateId): Promise<Buffer | null>;

  abstract transform(
    dateId: DayDateId,
    fileData: FileData
  ): Promise<FileOuput[]>;
}

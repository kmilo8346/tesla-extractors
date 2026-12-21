import axios from 'axios';
import * as cheerio from 'cheerio';
import z from 'zod';
import {
  FileData,
  FileOuput,
  MonthDateId,
  MonthExtractor,
} from '../../../../lib';

const SOURCE_URL = 'https://www.smmt.co.uk/post_category/registrations/';
const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};
const MONTH_MAP: Record<number, string> = {
  1: 'JANUARY',
  2: 'FEBRUARY',
  3: 'MARCH',
  4: 'APRIL',
  5: 'MAY',
  6: 'JUNE',
  7: 'JULY',
  8: 'AUGUST',
  9: 'SEPTEMBER',
  10: 'OCTOBER',
  11: 'NOVEMBER',
  12: 'DECEMBER',
};

interface IRawRegistration {
  model: string;
  registrations: string;
}

interface IData {
  top_montly_models: IRawRegistration[];
  top_yearly_models: IRawRegistration[];
}

/**
 * Extractor de los top modelos vendidos en el Reino Unido
 *
 * Obtiene el top 10 de los modelos en el mes y
 * tambien una vista del top 10 de los modelos en el año
 */
class Extractor extends MonthExtractor {
  constructor() {
    super({
      region: 'uk',
      topic: 'car_registrations',
      folders: ['car_registrations', 'countries', 'uk'],
      source: 'smmt_model',
      fileext: 'json',
    });
  }

  async download(dateId: MonthDateId): Promise<Buffer | null> {
    const { month } = dateId;
    const reportLink = await this.findReportLink(dateId);
    if (!reportLink) {
      return null;
    }

    const { data: html } = await axios.get(reportLink, {
      headers: REQUEST_HEADERS,
      timeout: 30000,
    });
    const $ = cheerio.load(html);

    const expectedMonth = MONTH_MAP[month];
    const monthRegex = new RegExp(`\\b${expectedMonth}\\b`);
    const ytdRegex = /\b(YEAR[-\s]+TO[-\s]+DATE|YTD)\b/;

    const tables = $('table');
    let monthlyTable: typeof tables | null = null;
    let yearlyTable: typeof tables | null = null;

    tables.each((_, el) => {
      const table = $(el);
      const rows = table.find('tr');
      if (rows.length !== 11) {
        return;
      }
      const headerText = rows
        .eq(0)
        .find('th, td')
        .toArray()
        .map((cell) => $(cell).text().trim().toUpperCase())
        .join(' ');

      if (!monthlyTable && monthRegex.test(headerText)) {
        monthlyTable = table;
      } else if (!yearlyTable && ytdRegex.test(headerText)) {
        yearlyTable = table;
      }
    });

    if (!monthlyTable) {
      return null;
    }
    if (!yearlyTable) {
      if (month === 1) {
        yearlyTable = monthlyTable;
      } else {
        return null;
      }
    }

    const getDataFromTable = (table: typeof tables) => {
      const rows = table.find('tr').toArray().slice(1);
      const data: IRawRegistration[] = [];
      for (const row of rows) {
        const cells = $(row)
          .find('th, td')
          .toArray()
          .map((cell) => $(cell).text().trim());
        if (cells.length < 3) {
          continue;
        }
        const modelParts = cells.slice(1, -1).filter(Boolean);
        const rawModel =
          modelParts.length === 2 &&
          modelParts[1]
            .toUpperCase()
            .startsWith(`${modelParts[0].toUpperCase()} `)
            ? modelParts[1]
            : modelParts.join(' ');
        const model = rawModel.replace(/\s+/g, ' ').trim();
        const registrations = cells[cells.length - 1];
        if (!model || !registrations) {
          throw new Error('Invalid model row in top 10 table');
        }
        data.push({
          model,
          registrations,
        });
      }
      if (data.length !== 10) {
        throw new Error(`Expected 10 rows in top 10 table, got ${data.length}`);
      }
      return data;
    };

    const topMonthlyModels = getDataFromTable(monthlyTable);
    const topYearlyModels = getDataFromTable(yearlyTable);

    const data: IData = {
      top_montly_models: topMonthlyModels,
      top_yearly_models: topYearlyModels,
    };

    return Buffer.from(JSON.stringify(data, null, 2));
  }

  private async findReportLink(dateId: MonthDateId): Promise<string | null> {
    const { year, month } = dateId;

    // El reporte de (year, month) se publica en los primeros días del mes siguiente.
    // month es 1-indexed, por lo que new Date(year, month, 1) apunta al 1 del mes siguiente.
    const publicationStart = new Date(year, month, 1);
    const publicationEnd = new Date(year, month + 1, 1);

    let reportLink: string | null = null;
    const maxPages = 30;

    for (let page = 1; page <= maxPages; page++) {
      const pageUrl = page === 1 ? SOURCE_URL : `${SOURCE_URL}page/${page}/`;
      let mainPage: string;
      try {
        const res = await axios.get(pageUrl, {
          headers: REQUEST_HEADERS,
          timeout: 30000,
        });
        mainPage = res.data;
      } catch (err) {
        if (axios.isAxiosError(err) && err.response?.status === 404) {
          break;
        }
        throw err;
      }

      const $page = cheerio.load(mainPage);
      const cards = Array.from($page('.post-list a'));
      if (cards.length === 0) {
        break;
      }

      let passedTargetMonth = false;
      for (const card of cards) {
        const $card = $page(card);
        const dateText = $card.find('.text-10').text().trim();
        const reportDate = new Date(dateText);
        if (Number.isNaN(reportDate.getTime())) {
          continue;
        }

        if (reportDate < publicationStart) {
          passedTargetMonth = true;
          break;
        }

        if (reportDate >= publicationEnd) {
          continue;
        }

        const subcategories = Array.from(
          $card.find('.subcategories-container span')
        ).map((el) => $page(el).text().trim().toLowerCase());
        if (!subcategories.includes('car registrations')) {
          continue;
        }

        reportLink = $card.attr('href') || null;
      }

      if (passedTargetMonth) {
        break;
      }
    }

    return reportLink;
  }

  async transform(
    dateId: MonthDateId,
    fileData: FileData
  ): Promise<FileOuput[]> {
    const { year, month } = dateId;

    // Parseo el json stringify que viene
    const data: IData = JSON.parse(fileData.data.toString('utf-8'));

    const Schema = z
      .object({
        year: z.number(),
        month: z.number(),
        model: z.string().trim().toUpperCase(),
        registrations: z.preprocess(
          (val: string) => parseInt(val.replace(/,/g, ''), 10),
          z.number().int()
        ),
      })
      .strict();

    const topMonthlyModels = data.top_montly_models.map(
      ({ model, registrations }) => {
        // valido con zod
        const parsed = Schema.parse({
          year,
          month,
          model,
          registrations,
        });
        return parsed;
      }
    );

    const topYearlyModels = data.top_yearly_models.map(
      ({ model, registrations }) => {
        // valido con zod
        const parsed = Schema.parse({
          year,
          month,
          model,
          registrations,
        });
        return parsed;
      }
    );

    return [
      {
        name: 'top_10_registrations_by_model',
        data: topMonthlyModels,
      },
      {
        name: 'top_10_ytd_registrations_by_model',
        data: topYearlyModels,
      },
    ];
  }

  async debug() {}
}

export default new Extractor();

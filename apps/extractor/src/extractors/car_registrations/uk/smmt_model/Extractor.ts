import axios from 'axios';
import * as cheerio from 'cheerio';
import z from 'zod';
import {
  FileData,
  FileOuput,
  MonthDateId,
  MonthExtractor,
} from '../../../../lib';

const SOURCE_URL = 'https://www.smmt.co.uk/vehicle-data/car-registrations/';
const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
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
      folders: ['car_registrations', 'countries', 'uk'],
      source: 'smmt_model',
      fileext: 'json',
    });
  }

  async download(dateId: MonthDateId): Promise<Buffer | null> {
    const { year, month } = dateId;

    const { data: html } = await axios.get(SOURCE_URL, {
      headers: REQUEST_HEADERS,
      timeout: 30000,
    });
    const $ = cheerio.load(html);

    // Ubico el data tab id de los top models
    const topModelsTabId = $(
      '.buttons-container .tab-btn[data-tab-slug="top-models"]'
    ).attr('data-tab-id');
    if (!topModelsTabId) {
      throw new Error('The top models tab id was not found');
    }

    // Ubico el container del tab de los top models
    const topModelsContainer = $(
      `.tabs-container .tab-container[data-tab-id="${topModelsTabId}"]`
    );
    if (topModelsContainer.length === 0) {
      throw new Error('The top models container was not found');
    }

    // Obtengo las dos tablas que contiene el container
    const tables = topModelsContainer.find('table');
    if (tables.length !== 2) {
      throw new Error('The number of tables is not 2');
    }

    // Valido que el mes y el año publicados en la página coincidan con dateId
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
    const expectedMonth = MONTH_MAP[month];

    const monthText = $(tables[0])
      .find('tbody tr:nth-child(1) th:nth-child(2)')
      .text()
      .trim()
      .toUpperCase();
    if (monthText !== expectedMonth) {
      return null;
    }

    const fileNameText = $('.copy.file-name').text().trim().toUpperCase();
    const dateMatch = fileNameText.match(
      /\b(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)\s+(\d{4})\b/
    );
    if (!dateMatch) {
      throw new Error('Published month and year not found on page');
    }
    const pageMonth = dateMatch[1];
    const pageYear = parseInt(dateMatch[2], 10);
    if (pageMonth !== expectedMonth || pageYear !== year) {
      return null;
    }

    // Ambas tablas tienen la misma estructura
    const getDataFromTable = (table: typeof tables) => {
      const rows = table.find('tbody tr').toArray();
      // Elimino la primera row que es el header
      rows.shift();
      const data: IRawRegistration[] = [];
      for (const row of rows) {
        const cells = $(row).find('td');
        if (cells.length < 3) {
          continue;
        }
        const model = $(cells[1]).text().trim();
        const registrations = $(cells[2]).text().trim();
        data.push({
          model,
          registrations,
        });
      }
      return data;
    };

    const topMonthlyModels = getDataFromTable(tables.eq(0));
    const topYearlyModels = getDataFromTable(tables.eq(1));

    const data: IData = {
      top_montly_models: topMonthlyModels,
      top_yearly_models: topYearlyModels,
    };

    return Buffer.from(JSON.stringify(data, null, 2));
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

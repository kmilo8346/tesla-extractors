import AdmZip from 'adm-zip';
import axios from 'axios';
import * as cheerio from 'cheerio';
import xlsx, { CellObject } from 'xlsx';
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
const BRAND_ALIASES: Record<string, string> = {
  PORSHCE: 'PORSCHE',
  MERCEDES: 'MERCEDES-BENZ',
};

class Extractor extends MonthExtractor {
  constructor() {
    super({
      region: 'uk',
      topic: 'car_registrations',
      folders: ['car_registrations', 'countries', 'uk'],
      source: 'smmt',
      fileext: 'xls',
    });
  }

  async download(dateId: MonthDateId): Promise<Buffer | null> {
    const zipBuffer = await this.donwloadZip(dateId);
    if (!zipBuffer) {
      return null;
    }

    // Ahora necesito cargar el zip en memoria
    // encontrar el archivo xls/xlsx de marcas (Cars_* / Car_*) y retornar su buffer
    const zip = new AdmZip(zipBuffer);

    const excelEntries = zip.getEntries().filter((entry) => {
      const name = entry.entryName;
      return (
        !name.startsWith('__MACOSX') &&
        (name.toLowerCase().endsWith('.xls') ||
          name.toLowerCase().endsWith('.xlsx'))
      );
    });

    const carEntry =
      excelEntries.find((entry) => {
        const baseName = entry.entryName.split('/').pop() || '';
        return /^cars?_/i.test(baseName);
      }) || excelEntries[excelEntries.length - 1];

    if (!carEntry) {
      throw new Error('Excel file not found in zip');
    }

    return carEntry.getData();
  }

  async transform(
    dateId: MonthDateId,
    fileData: FileData
  ): Promise<FileOuput[]> {
    const { year, month } = dateId;
    const workbook = xlsx.read(fileData.data, { type: 'buffer' });

    // Me quedo con la primera hora
    const sheetName = workbook.SheetNames[0];

    const sheet = workbook.Sheets[sheetName];
    const cells: { key: string; data: CellObject }[] = Object.keys(sheet).map(
      (key) => ({ key, data: sheet[key] })
    );

    // Me quedo con el contenido de la tabla entre la fila MARQUE y la fila de Total
    const totalLabels = new Set(['total', 'total market', 'grand total']);
    const startCell = cells.find(
      (cell) =>
        /^A\d+$/.test(cell.key) &&
        String(cell.data?.v ?? '').trim().toUpperCase() === 'MARQUE'
    );
    const endCell = cells.find(
      (cell) =>
        /^A\d+$/.test(cell.key) &&
        totalLabels.has(
          String(cell.data?.w ?? cell.data?.v ?? '')
            .trim()
            .toLowerCase()
        )
    );
    if (!startCell || !endCell) {
      throw new Error('Table start or end row not found');
    }
    const startRow = parseInt(startCell.key.slice(1), 10);
    const endRow = parseInt(endCell.key.slice(1), 10);

    const cellMap = new Map<string, CellObject>();
    for (const cell of cells) {
      cellMap.set(cell.key, cell.data);
    }

    // Extraigo la información de la tabla
    const raw: {
      brand: string;
      registrations: number;
      market_share: number;
    }[] = [];
    for (let row = startRow + 1; row < endRow; row++) {
      const brandCell = cellMap.get(`A${row}`);
      if (!brandCell || brandCell.t !== 's') {
        continue;
      }
      const brand = brandCell.v;
      const registrations = cellMap.get(`B${row}`)?.v || 0;
      // Si los registros son 0 los ignoro
      if (registrations === 0) {
        continue;
      }
      const market_share = cellMap.get(`C${row}`)?.v;
      raw.push({
        brand: brand as string,
        registrations: registrations as number,
        market_share: market_share as number,
      });
    }

    // Valido con zod
    const Schema = z
      .object({
        year: z.number(),
        month: z.number(),
        brand: z
          .string()
          .trim()
          .toUpperCase()
          .transform((brand) => BRAND_ALIASES[brand] ?? brand),
        registrations: z.number().int(),
        market_share: z.number(),
      })
      .strict();

    type IRegistrations = z.infer<typeof Schema>;
    const registrations: IRegistrations[] = [];
    for (const item of raw) {
      const parsed = Schema.parse({
        year,
        month,
        ...item,
      });
      registrations.push(parsed);
    }

    return [
      {
        name: 'registrations_by_brand',
        data: registrations,
      },
    ];
  }

  async debug() {}

  private async donwloadZip(dateId: MonthDateId): Promise<Buffer | null> {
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
        const res = await axios.get(pageUrl, { headers: REQUEST_HEADERS });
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

        // Siempre almaceno el último link que cumple la condición
        // porque el reporte mensual es lo primero que se publica en el mes
        reportLink = $card.attr('href') || null;
      }

      if (passedTargetMonth) {
        break;
      }
    }

    // Si no existe informo que los datos aún no están publicados
    if (!reportLink) {
      return null;
    }

    // Descargo el reporte donde está el link de descarga
    const response = await axios.get(reportLink, { headers: REQUEST_HEADERS });
    const $ = cheerio.load(response.data);

    // Encuentro el link de descarga
    // Que es el elemento a con selector ".file-download-single .btn"
    const downloadLink = $('.file-download-single .btn').attr('href');

    if (!downloadLink) {
      throw new Error('Download link not found');
    }

    // Descargo el zip
    const fileContent = await axios.get(downloadLink, {
      responseType: 'arraybuffer',
      headers: REQUEST_HEADERS,
    });

    return Buffer.from(fileContent.data);
  }
}

export default new Extractor();

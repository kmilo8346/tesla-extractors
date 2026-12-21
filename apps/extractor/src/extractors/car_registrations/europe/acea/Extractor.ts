import PDFParser, { Output, Text } from 'pdf2json';
import puppeteer, { Browser, Page } from 'puppeteer';
import z from 'zod';
import {
  FileData,
  FileOuput,
  MonthDateId,
  MonthExtractor,
} from '../../../../lib';

const SOURCE_URL =
  'https://www.acea.auto/nav/?content=passenger-car-registrations';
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
const MONTH_NAME_TO_NUMBER: Record<string, number> = Object.fromEntries(
  Object.entries(MONTH_MAP).map(([num, name]) => [name, Number(num)])
);
const MAX_NAV_ATTEMPTS = 8;
const NAV_TIMEOUT_MS = 60000;
const MAX_PAGES = 20;

function parsePublishedMonthYear(
  text: string
): { year: number; month: number } | null {
  const match = text.trim().toUpperCase().match(/([A-Z]+)\s+(\d{4})$/);
  if (!match) return null;
  const month = MONTH_NAME_TO_NUMBER[match[1]];
  if (!month) return null;
  return { year: Number(match[2]), month };
}

async function gotoWithRetry(
  page: Page,
  url: string,
  selector: string
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_NAV_ATTEMPTS; attempt++) {
    try {
      const response = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: NAV_TIMEOUT_MS,
      });
      if (response && response.status() >= 500) {
        throw new Error(`HTTP ${response.status()}`);
      }
      await page.waitForSelector(selector, { timeout: NAV_TIMEOUT_MS });
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

class Extractor extends MonthExtractor {
  constructor() {
    super({
      region: 'europe',
      topic: 'car_registrations',
      folders: ['car_registrations', 'global'],
      source: 'acea',
      fileext: 'pdf',
    });
  }

  async download(dateId: MonthDateId): Promise<Buffer | null> {
    const { year, month } = dateId;

    const browser: Browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    try {
      const page = await browser.newPage();

      // Infiero la fecha de publicación esperada (1 mes después)
      const expectedPublishedDate = new Date(year, month);
      const expectedPublishedYear = expectedPublishedDate.getFullYear();
      const expectedPublishedMonth = expectedPublishedDate.getMonth() + 1;
      const expectedPublishedText = `${MONTH_MAP[expectedPublishedMonth]} ${expectedPublishedYear}`;
      const expectedIndex =
        expectedPublishedYear * 12 + expectedPublishedMonth;

      let articleUrl: string | null = null;
      for (let pageNum = 1; pageNum <= MAX_PAGES; pageNum++) {
        const listUrl =
          pageNum === 1 ? SOURCE_URL : `${SOURCE_URL}&pageNumber=${pageNum}`;
        await gotoWithRetry(page, listUrl, '.post');

        const posts = await page.$$eval('.post', (els) =>
          els.map((el) => {
            const link = el.querySelector('.excerpt h2 a') as HTMLAnchorElement | null;
            const terms = el.querySelector('.terms');
            return {
              title: (link?.textContent || '').trim().toUpperCase(),
              href: link?.href || '',
              publishedDateText: (terms?.textContent || '').trim().toUpperCase(),
            };
          })
        );

        for (const post of posts) {
          if (
            (post.title.startsWith('NEW CAR REGISTRATIONS:') ||
              post.title.startsWith('PASSENGER CAR REGISTRATIONS:')) &&
            post.publishedDateText.endsWith(expectedPublishedText)
          ) {
            articleUrl = post.href;
            break;
          }
        }

        if (articleUrl) break;

        if (posts.length === 0) return null;

        const firstParsed = parsePublishedMonthYear(
          posts[0].publishedDateText
        );
        if (
          pageNum === 1 &&
          firstParsed &&
          firstParsed.year * 12 + firstParsed.month < expectedIndex
        ) {
          return null;
        }

        const lastParsed = parsePublishedMonthYear(
          posts[posts.length - 1].publishedDateText
        );
        if (
          lastParsed &&
          lastParsed.year * 12 + lastParsed.month < expectedIndex
        ) {
          return null;
        }

        const hasNextPage = await page.$(
          `.acea-page-link[data-page="${pageNum + 1}"]`
        );
        if (!hasNextPage) return null;
      }

      if (!articleUrl) {
        return null;
      }

      await gotoWithRetry(page, articleUrl, '.download-buttons a');

      const links = await page.$$('.download-buttons a');
      if (links.length !== 1) {
        throw new Error('Unexpected number of links');
      }
      const downloadUrl = await links[0].evaluate((el) => el.href);

      let lastError: unknown;
      for (let attempt = 1; attempt <= MAX_NAV_ATTEMPTS; attempt++) {
        try {
          const base64 = await page.evaluate((url: string) => {
            return fetch(url)
              .then((res) => {
                if (!res.ok) {
                  throw new Error(`HTTP ${res.status}`);
                }
                return res.arrayBuffer();
              })
              .then((buf) => {
                const bytes = new Uint8Array(buf);
                let binary = '';
                for (let i = 0; i < bytes.length; i++) {
                  binary += String.fromCharCode(bytes[i]);
                }
                return btoa(binary);
              });
          }, downloadUrl);

          const buffer = Buffer.from(base64, 'base64');
          if (buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
            return buffer;
          }
          throw new Error('Downloaded file is not a valid PDF');
        } catch (err) {
          lastError = err;
          await gotoWithRetry(page, articleUrl, '.download-buttons a');
        }
      }
      throw lastError;
    } finally {
      await browser.close();
    }
  }

  async transform(
    dateId: MonthDateId,
    fileData: FileData
  ): Promise<FileOuput[]> {
    const { year, month } = dateId;

    // Convierto el pdf a json
    const pdfJSON = await new Promise<Output>((resolve, reject) => {
      const pdfParser = new PDFParser();

      pdfParser.on('pdfParser_dataError', (errData) =>
        reject(errData.parserError)
      );

      pdfParser.on('pdfParser_dataReady', async (pdfData) => {
        resolve(pdfData);
      });

      pdfParser.loadPDF(fileData.path);
    });

    // Me quedo siempre con la ultima página
    const tablePage = pdfJSON.Pages[pdfJSON.Pages.length - 1];

    // Armo la tabla usando las coordenadas
    // Para crear un row necesito dejar en un arreglo
    // los que tenga la y igual o muy cercana
    const TOLERANCE = 0.18;
    const rows: Text[][] = [];
    for (let i = 0; i < tablePage.Texts.length; i++) {
      const text = tablePage.Texts[i];
      const raw = decodeURIComponent(text.R[0].T).trim();

      if (!raw) {
        continue;
      }

      // Ignorar superíndices de notas al pie junto al nombre de la marca
      if (text.x < 10 && /^\d+$/.test(raw)) {
        continue;
      }

      // Busco a que row pertenece
      // Si no hay ninguno, se crea un nuevo row
      const match = rows.find((row) => {
        return Math.abs(row[0].y - text.y) < TOLERANCE;
      });
      if (match) {
        match.push(text);
      } else {
        rows.push([text]);
      }
    }

    // Ordeno cada fila por coordenada x y uno fragmentos de números partidos por pdf2json
    const normalizedRows: { brand: string; values: string[] }[] = [];
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      const [brandEl, ...restEls] = row;
      const brandRaw = decodeURIComponent(brandEl.R[0].T).trim();
      const mergedValues: { text: string; x: number }[] = [];
      for (const el of restEls) {
        const token = decodeURIComponent(el.R[0].T).trim();
        const prev = mergedValues[mergedValues.length - 1];
        const shouldMerge =
          prev !== undefined &&
          /^\d/.test(token) &&
          (prev.text === '-' ||
            prev.text === '+' ||
            prev.text.endsWith('.') ||
            /,\d{1,2}$/.test(prev.text) ||
            el.x - prev.x < 0.8);
        if (shouldMerge) {
          prev.text += token;
        } else {
          mergedValues.push({ text: token, x: el.x });
        }
      }
      normalizedRows.push({
        brand: brandRaw,
        values: mergedValues.map((v) => v.text),
      });
    }

    // Filtro los rows validos
    // Un row es valido si el primer elemento empieza
    // con texto y los demas elementos son 8 a 10 numeros
    // (las columnas % Change pueden venir vacías cuando ambos meses son 0)
    const validRows = normalizedRows.filter(({ brand: brandRaw, values }) => {
      const brand = brandRaw.toUpperCase();
      if (/^[a-zA-Z]/.test(brand)) {
        const isValid = values.every((value) => {
          const digits = value
            // todas las comas, puntos, guiones y signos de suma
            // deben ser eliminados para validar que sea un numero
            .replace(/,|-|\+|\./g, '');
          return !Number.isNaN(parseInt(digits));
        });
        if (isValid && values.length >= 8 && values.length <= 10) {
          return true;
        }
      }

      return false;
    });

    // Cambio el nombre de others por ${group} others
    // solo hay dos others uno para Volkswagen Group
    // y otro para Stellantis
    let assignedFirst = false;
    for (let i = 0; i < validRows.length; i++) {
      const row = validRows[i];
      const brand = row.brand.toUpperCase();
      if (brand === 'OTHERS') {
        if (!assignedFirst) {
          assignedFirst = true;
          row.brand = 'Volkswagen Group Others';
        } else {
          row.brand = 'Stellantis Others';
        }
      }
    }

    // Valido la data con zod
    const Schema = z
      .object({
        year: z.number(),
        month: z.number(),
        brand: z.preprocess((val: string) => {
          return val
            .trim()
            .toUpperCase()
            .replace(/\s+/g, '_')
            .replace(/-/g, '_');
        }, z.string()),
        registrations: z.preprocess((val: string) => {
          return parseInt(val.trim().replace(/,/g, ''));
        }, z.number().int()),
        market_share: z.preprocess((val: string) => {
          return parseFloat(val.trim());
        }, z.number()),
      })
      .strict();
    type Registrations = z.infer<typeof Schema>;

    const registrations: Registrations[] = [];
    for (const row of validRows) {
      const parsed = Schema.parse({
        year,
        month,
        brand: row.brand,
        registrations: row.values[2],
        market_share: row.values[0],
      });

      registrations.push(parsed);
    }

    return [
      {
        name: 'eu_efta_uk_registrations_by_brand',
        data: registrations,
      },
    ];
  }

  async debug() {}
}

export default new Extractor();

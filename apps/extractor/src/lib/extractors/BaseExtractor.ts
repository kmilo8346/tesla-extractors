import { appendFileSync, existsSync, mkdirSync } from 'fs';
import { mkdtemp, rm, unlink, writeFile } from 'fs/promises';
import { Parser } from 'json2csv';
import os from 'os';
import path from 'path';
import chalk from 'chalk';
import { getRawStorage, RawStorage } from '../storage/RawStorage';

const SOURCES_PATH = path.join(
  process.cwd(),
  process.env.TESLA_DATA_LOCAL_PATH
);

const SLUG_REGEX = /^[a-z0-9_]+$/;

export type ExtractorTopic = 'car_registrations' | 'earning_calls';

export interface FileData {
  path: string;
  data: Buffer;
}

export interface FileOuput {
  name: string;
  data: any[];
  fields?: string[];
}

export interface Config {
  region: string;
  topic: ExtractorTopic;
  folders: string[];
  source: string;
  fileext: string;
  disabled?: boolean;
}

export class DateId {
  public year: number;

  constructor(year: number) {
    this.year = year;
  }

  static fromText(text: string): DateId {
    const year = parseInt(text);
    return new DateId(year);
  }

  valueOf(): number {
    return this.year;
  }

  toString(): string {
    return this.year.toString();
  }

  equals(dateId: DateId): boolean {
    return this.valueOf() === dateId.valueOf();
  }

  greaterThan(dateId: DateId): boolean {
    return this.valueOf() > dateId.valueOf();
  }

  lessThan(dateId: DateId): boolean {
    return this.valueOf() < dateId.valueOf();
  }

  greaterOrEqualThan(dateId: DateId): boolean {
    return this.valueOf() >= dateId.valueOf();
  }

  lessOrEqualThan(dateId: DateId): boolean {
    return this.valueOf() <= dateId.valueOf();
  }
}

export abstract class BaseExtractor<C extends Config = Config> {
  public config: C;
  public dataPath: string;
  protected storage: RawStorage;

  constructor(config: C) {
    if (!SLUG_REGEX.test(config.region)) {
      throw new Error(
        `Invalid extractor region "${config.region}": must match ${SLUG_REGEX}`
      );
    }
    if (!SLUG_REGEX.test(config.source)) {
      throw new Error(
        `Invalid extractor source "${config.source}": must match ${SLUG_REGEX}`
      );
    }

    this.config = config;
    this.dataPath = path.join(SOURCES_PATH, path.join(...config.folders));
    this.storage = getRawStorage();

    // Crear directorio de salida CSV
    mkdirSync(this.dataPath, { recursive: true });
  }

  protected getStoragePrefix(): string {
    const { region, topic, source } = this.config;
    return `${region}/${topic}/${source}`;
  }

  protected getRawKey(fileName: string): string {
    return `${this.getStoragePrefix()}/${fileName}`;
  }

  protected async withTempFile<T>(
    fileName: string,
    data: Buffer,
    fn: (tempPath: string) => Promise<T>
  ): Promise<T> {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'tesla-extractor-'));
    const tempPath = path.join(tempDir, fileName);
    try {
      await writeFile(tempPath, data);
      return await fn(tempPath);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  /**
   * Infiere por la fecha que id debería
   * estar publicado en la fuente.
   */
  abstract resolveId(): Promise<DateId>;

  /**
   * Resuelve el id de la fecha a partir de un texto
   * @param text
   */
  abstract resolveIdFromText(text: string): Promise<DateId>;

  /**
   * Extrae la informacion de la fuente
   * la transforma y la guarda en los archivos csv
   */
  async extract(): Promise<void> {
    const { region, topic, source, fileext } = this.config;

    console.log('');

    if (this.config.disabled) {
      console.log(`> ${chalk.yellow(`Extractor ${source} is disabled`)}`);
      return;
    }

    console.log(`Running [${region}/${topic}] ${source} extractor...`);

    const dateId = await this.resolveId();
    const fileName = `${dateId.toString()}.${fileext}`;
    const rawKey = this.getRawKey(fileName);

    // Si ya tengo el fichero no hago nada
    const exists = await this.storage.exists(rawKey);
    if (exists) {
      console.log(`> ${chalk.gray(`File ${rawKey} already downloaded`)}`);
      return;
    }

    console.log('- Checking source...');

    // Lo mando a descargar
    let result: Buffer | null = null;
    try {
      result = await this.download(dateId);
    } catch (error) {
      console.error(error);
      console.log(`> ${chalk.red(`Error downloading ${fileName}`)}`);

      // Espero un segundo para que los errores
      // se vean antes de la ejecución del siguiente extractor
      await new Promise((resolve) => setTimeout(resolve, 1000));
      // Salta la ejecución del extractor
      // para no detener los demás, ahi debo revisar que le pasa
      return;
    }

    if (result === null) {
      console.log(`> ${chalk.yellow(`Data ${fileName} not published yet`)}`);
      return;
    }

    // Guardo el archivo crudo en storage
    await this.storage.put(rawKey, result);

    try {
      // Lo mando a transformar (archivo temporal en /tmp solo durante transform)
      const fileOutputs = await this.withTempFile(
        fileName,
        result,
        (tempPath) =>
          this.transform(dateId, {
            path: tempPath,
            data: result,
          })
      );

      // Lo mando a salvar
      await this.save(dateId, fileOutputs);
    } catch (error) {
      // Si falla la transformación o el guardado
      // elimino el archivo descargado
      // para que no quede un archivo sin procesar
      console.log('- Cleaning downloaded file...');
      await this.storage.delete(rawKey);

      // Imprimo el error
      console.error(error);
      console.log(`> ${chalk.red(`Error doing transformation`)}`);

      // Salta la ejecución del extractor
      // para no detener los demás, ahi debo revisar que le pasa
      return;
    }
  }

  /**
   * Salvo los datos en los archivos csv
   * @param fileOutputs
   */
  async save(dateId: DateId, fileOutputs: FileOuput[]): Promise<void> {
    // Guardo los archivos
    for (const fileOutput of fileOutputs) {
      const filePath = path.join(this.dataPath, `${fileOutput.name}.csv`);

      const json2csvParser = new Parser({
        fields: fileOutput.fields,
      });
      const csv = json2csvParser.parse(fileOutput.data);
      const fileExists = existsSync(filePath);

      // Si el archivo existe, omito la cabecera
      let csvData = csv;
      if (fileExists) {
        csvData = `\n${csv.split('\n').slice(1).join('\n')}`;
      }

      appendFileSync(filePath, csvData);

      console.log(
        `> ${chalk.green(`Saved [${dateId.toString()}] ${fileOutput.name}`)}`
      );
    }
  }

  /**
   * Reindexa los datos en base a los archivos crudos en storage
   */
  async reindex(): Promise<void> {
    const { fileext } = this.config;
    const prefix = `${this.getStoragePrefix()}/`;

    // Cargo las claves de storage
    const keys = await this.storage.list(prefix);

    // Ignore ficheros ocultos, prefijo _ o subcarpetas
    const downloadKeys = keys.filter((key) => {
      const relative = key.slice(prefix.length);
      return (
        relative.length > 0 &&
        !relative.includes('/') &&
        !relative.startsWith('.') &&
        !relative.startsWith('_')
      );
    });

    // Creo download data que tiene mas info de los archivos
    const downloadData: { dateId: DateId; fileName: string; data: Buffer }[] =
      [];
    for (const key of downloadKeys) {
      const fileName = key.slice(prefix.length);
      const buffer = await this.storage.get(key);
      const dateId = await this.resolveIdFromText(
        fileName.replace(`.${fileext}`, '')
      );
      downloadData.push({
        dateId,
        fileName,
        data: buffer,
      });
    }

    // Ordeno los archivos por date id
    downloadData.sort((a, b) => {
      return a.dateId.valueOf() - b.dateId.valueOf();
    });

    // Transformo cada archivo y lo guardo
    const deletedMap: { [key: string]: boolean } = {};
    for (const download of downloadData) {
      const { dateId, fileName, data } = download;

      const outputs = await this.withTempFile(fileName, data, (tempPath) =>
        this.transform(dateId, {
          path: tempPath,
          data,
        })
      );

      // Como estoy reindexando, debo sobre escribir los archivos
      // por eso elimino los archivos antes de guardar los nuevos
      // pero esto lo hago una sola vez por cada archivo
      for (const output of outputs) {
        if (!deletedMap[output.name]) {
          // Lo dejo en un try catch por si no existe el archivo
          try {
            await unlink(path.join(this.dataPath, `${output.name}.csv`));
          } catch (error) {}
          deletedMap[output.name] = true;
        }
      }

      // Guardo los archivos
      await this.save(dateId, outputs);
    }
  }

  /**
   * Descarga de la fuente
   * los datos de la fecha indicada
   * @param dateId
   * @returns Buffer | null si no hay datos
   */
  abstract download(dateId: DateId): Promise<Buffer | null>;

  /**
   * Transforma los datos descargados
   * y retorna un arreglo de FileOuput
   * cada FileOuput tiene el nombre del archivo
   * y los objetos a agregar al archivo
   * @param dateId
   * @param fileData
   */
  abstract transform(dateId: DateId, fileData: FileData): Promise<FileOuput[]>;

  /**
   * Lógica para probar el funcionamiento del extractor.
   * Se usa principalmente para construir el extractor.
   */
  async debug(): Promise<void> {}
}

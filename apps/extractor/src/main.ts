import extractors from './extractors';
import { BaseGenerator, closeExtractorDb } from './lib';

const DEBUG_EXTRACTOR = process.env['DEBUG_EXTRACTOR'];
const DEBUG_GENERATOR = process.env['DEBUG_GENERATOR'];
const isDebugMode = Boolean(DEBUG_EXTRACTOR || DEBUG_GENERATOR);

const run = async () => {
  try {
    // Corriendo en modo debug
    if (isDebugMode) {
      console.log(`Running in debug mode...`);

      // Debug extractor
      if (DEBUG_EXTRACTOR) {
        // Encuentro el extractor
        const toDebug = extractors.find(
          (e) => e.config.source === DEBUG_EXTRACTOR
        );

        if (!toDebug) {
          console.error(`Extractor ${DEBUG_EXTRACTOR} not found`);
        } else {
          await toDebug.debug();
        }
      }

      // Debug generator
      if (DEBUG_GENERATOR) {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const generators: BaseGenerator[] = require('./generators').default;
        // Encuentro el generator
        const toDebug = generators.find((t) => t.getId() === DEBUG_GENERATOR);

        if (!toDebug) {
          console.error(`Generator ${DEBUG_GENERATOR} not found`);
        } else {
          await toDebug.debug();
        }
      }
    }
    // Corriendo en modo producción
    else {
      // Ejecuto los extractores
      for (const extractor of extractors) {
        await extractor.extract();
      }
    }
  } finally {
    await closeExtractorDb();
  }

  process.exit(0);
};

run();

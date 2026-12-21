# Producto — Plataforma de Extractores de Datos Automotrices

## Visión

Este proyecto es una **plataforma fuente de datos automotrices** a nivel mundial (el nombre `tesla-extractors` es histórico; el alcance no se limita a Tesla).

Su objetivo es conectarse a fuentes públicas oficiales (asociaciones automotrices, gobiernos, APIs, reportes) para extraer la mayor cantidad de información útil posible —matriculaciones por marca y modelo, participación de eléctricos vs. combustión, segmentos, etc.— y dejarla almacenada y estructurada de forma automatizada.

Otros sistemas y aplicaciones consumirán esta plataforma como **fuente de verdad** (inicialmente por API y luego reaccionando a eventos cada vez que una fuente publique datos nuevos) para construir sus propias bases de datos y vistas.

---

## Conceptos clave

### Fuente (`source`)
Una **fuente** es un origen concreto de datos en internet con su propio calendario o mecanismo de publicación (por ejemplo: un PDF mensual, una API estadística, un archivo Excel dentro de un `.zip`, o tablas HTML en una nota de prensa).

### Extractor
Un **extractor** es el módulo de código asociado **1 a 1 con una fuente**. Su responsabilidad es:
1. Determinar el período que corresponde consultar (`DateId`: mensual `YYYY-MM`, diario `YYYY-MM-DD` o trimestral `YYYY-Q1`).
2. Descargar el archivo crudo desde la fuente y guardarlo en Storage (si aún no existe).
3. Transformar el archivo crudo en conjuntos de datos estructurados.
4. Delegar el guardado y la reindexación a `BaseExtractor` (un extractor no escribe SQL ni gestiona storage directamente).

### Regla para separar o agrupar extractores
- **Separar en distintos extractores** cuando la obtención implique archivos, formatos o lógicas independientes —aunque pertenezcan al mismo sitio y se publiquen el mismo día—.
  - *Ejemplo:* en Reino Unido, `smmt` descarga un `.zip` y extrae un Excel (`.xls`) de marcas, mientras que `smmt_model` scrapea tablas HTML de la nota de prensa y guarda un `.json` de modelos. Mantenerlos separados simplifica el código, conserva cada archivo crudo fiel al original y aísla fallos si una de las dos partes cambia.
- **Mantener en un solo extractor** cuando toda la información viene dentro del **mismo archivo ya descargado** (por ejemplo, un único PDF o Excel que contiene tablas por marca, por modelo y por tipo de combustible).

---

## Flujo de datos y almacenamiento

### 1. Archivos crudos — Google Cloud Storage
Cada archivo descargado se almacena sin modificar en Google Cloud Storage (o en el emulador local `fake-gcs-server` en desarrollo) con una ruta fija, explícita y validada:

```text
{region}/{topic}/{source}/{periodo}.{ext}
```

Ejemplos:
- `germany/car_registrations/kba/2026-10.xlsx`
- `europe/car_registrations/acea/2026-10.pdf`
- `uk/car_registrations/smmt/2026-11.xls`
- `uk/car_registrations/smmt_model/2026-11.json`

Esto permite auditar exactamente qué publicó cada fuente y **reindexar** los datos en cualquier momento sin volver a descargar desde internet.

### 2. Datos estructurados — PostgreSQL *(siguiente etapa)*
Los resultados de `transform()` se almacenan en PostgreSQL siguiendo estas reglas:
- **Tablas propias por fuente:** cada fuente mantiene sus propias tablas en lugar de forzar una tabla global única, permitiendo que cada país/fuente sume nuevas métricas a futuro sin afectar al resto.
- **1 fuente → 1 o más tablas según la entidad:**
  - Métricas distintas sobre la **misma entidad** (ej. por marca: total, EV, híbrido, market share) van como columnas en la **misma tabla**.
  - Entidades de **distinto nivel** dentro del mismo documento (ej. ventas por marca vs. ventas por modelo vs. ventas por tipo de motor) van en **tablas separadas** asociadas a esa fuente.
- **Persistencia genérica en `BaseExtractor`:** los extractores solo devuelven sus datos transformados; `BaseExtractor` resuelve el guardado transaccional por período (`save`) y la reconstrucción completa desde los crudos en GCS (`reindex`).

### 3. Consumo externo — API y Eventos *(etapa futura)*
- Al guardarse nuevos datos de una fuente, el sistema emitirá **eventos**.
- Sistemas externos podrán consultar el historial inicial mediante una **API** y mantenerse actualizados de forma incremental escuchando esos eventos.

---

## Referencias
- Estado operativo de los extractores: `docs/estado-extractores.md`

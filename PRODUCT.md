# Product — Automotive Data Extractors Platform

## Vision

This project is a **global automotive data source platform** (the `tesla-extractors` name is legacy; the scope is not limited to Tesla).

Its goal is to connect to official public sources (automotive associations, governments, APIs, reports) to extract as much useful data as possible — registrations by brand and model, EV vs. combustion market share, segments, and more — and store it in an automated, structured way.

Other systems and applications will consume this platform as a **source of truth** (initially through an API and then by reacting to events whenever a source publishes new data) to build their own databases and views.

---

## Key Concepts

### Source (`source`)
A **source** is a specific public data origin on the internet with its own publication schedule or mechanism (for example: a monthly PDF, a statistical API, an Excel file inside a `.zip`, or HTML tables in a press release).

### Extractor
An **extractor** is the code module mapped **1-to-1 to a source**. Its responsibilities are:
1. Determine the target period to query (`DateId`: monthly `YYYY-MM`, daily `YYYY-MM-DD`, or quarterly `YYYY-Q1`).
2. Download the raw file from the source and store it in Storage (if it does not already exist).
3. Transform the raw file into structured datasets.
4. Delegate persistence and reindexing to `BaseExtractor` (an extractor does not write SQL or manage storage directly).

### Rule for Splitting vs. Grouping Extractors
- **Split into separate extractors** when fetching involves independent files, formats, or extraction logic — even if they belong to the same website and are published on the same date.
  - *Example:* in the UK, `smmt` downloads a `.zip` and extracts a brand Excel file (`.xls`), while `smmt_model` scrapes HTML tables from the press release into a `.json` file for models. Keeping them separate keeps the code simple, preserves each raw file in its original format, and isolates failures if one part changes.
- **Keep in a single extractor** when all the information comes from the **same already-downloaded file** (for example, a single PDF or Excel workbook containing tables by brand, by model, and by fuel type).

---

## Data Flow and Storage

### 1. Raw Files — Google Cloud Storage
Every downloaded file is stored unmodified in Google Cloud Storage (or the local `fake-gcs-server` emulator in development) under a fixed, explicit, validated path:

```text
{region}/{topic}/{source}/{period}.{ext}
```

Examples:
- `germany/car_registrations/kba/2026-10.xlsx`
- `europe/car_registrations/acea/2026-10.pdf`
- `uk/car_registrations/smmt/2026-11.xls`
- `uk/car_registrations/smmt_model/2026-11.json`

This makes it easy to audit exactly what each source published and to **reindex** data at any time without re-downloading from the internet.

### 2. Structured Data — PostgreSQL *(next stage)*
The outputs of `transform()` are stored in PostgreSQL following these rules:
- **Dedicated tables per source:** each source owns its own tables instead of forcing a single global table, allowing every country/source to add new metrics in the future without affecting others.
- **1 source → 1 or more tables by entity:**
  - Multiple metrics for the **same entity** (e.g., per brand: total, EV, hybrid, market share) belong as columns in the **same table**.
  - Entities at **different granularities** within the same document (e.g., registrations by brand vs. by model vs. by fuel type) belong in **separate tables** associated with that source.
- **Generic persistence in `BaseExtractor`:** extractors only return their transformed datasets; `BaseExtractor` handles transactional per-period writes (`save`) and full rebuilds from raw files in GCS (`reindex`).

### 3. External Consumption — API and Events *(future stage)*
- Whenever new data is saved for a source, the system will emit **events**.
- External systems will be able to fetch initial history through an **API** and stay incrementally updated by listening to those events.

---

## References
- Operational status of extractors: `docs/estado-extractores.md`

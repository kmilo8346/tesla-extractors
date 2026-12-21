-- Up Migration

-- 17 regional schemas for the 19 operational extractors
CREATE SCHEMA IF NOT EXISTS belgium;
CREATE SCHEMA IF NOT EXISTS czech_republic;
CREATE SCHEMA IF NOT EXISTS europe;
CREATE SCHEMA IF NOT EXISTS france;
CREATE SCHEMA IF NOT EXISTS germany;
CREATE SCHEMA IF NOT EXISTS greece;
CREATE SCHEMA IF NOT EXISTS hong_kong;
CREATE SCHEMA IF NOT EXISTS israel;
CREATE SCHEMA IF NOT EXISTS japan;
CREATE SCHEMA IF NOT EXISTS netherlands;
CREATE SCHEMA IF NOT EXISTS norway;
CREATE SCHEMA IF NOT EXISTS south_korea;
CREATE SCHEMA IF NOT EXISTS spain;
CREATE SCHEMA IF NOT EXISTS sweden;
CREATE SCHEMA IF NOT EXISTS switzerland;
CREATE SCHEMA IF NOT EXISTS turkey;
CREATE SCHEMA IF NOT EXISTS uk;

-- Belgium: febiac
CREATE TABLE IF NOT EXISTS belgium.febiac__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_belgium_febiac_brand_ym
  ON belgium.febiac__registrations_by_brand (year, month);

-- Czech Republic: sdacia
CREATE TABLE IF NOT EXISTS czech_republic.sdacia__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_czech_republic_sdacia_brand_ym
  ON czech_republic.sdacia__registrations_by_brand (year, month);

CREATE TABLE IF NOT EXISTS czech_republic.sdacia__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_czech_republic_sdacia_model_ym
  ON czech_republic.sdacia__registrations_by_model (year, month);

-- Europe: acea
CREATE TABLE IF NOT EXISTS europe.acea__eu_efta_uk_registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_europe_acea_brand_ym
  ON europe.acea__eu_efta_uk_registrations_by_brand (year, month);

-- France: pfa, pfa_brand
CREATE TABLE IF NOT EXISTS france.pfa__top_100_ytd_registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  ytd_registrations INTEGER NOT NULL,
  ytd_market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_france_pfa_model_ym
  ON france.pfa__top_100_ytd_registrations_by_model (year, month);

CREATE TABLE IF NOT EXISTS france.pfa_brand__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_france_pfa_brand_ym
  ON france.pfa_brand__registrations_by_brand (year, month);

-- Germany: kba
CREATE TABLE IF NOT EXISTS germany.kba__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  value INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_germany_kba_model_ym
  ON germany.kba__registrations_by_model (year, month);

-- Greece: seaa
CREATE TABLE IF NOT EXISTS greece.seaa__ytd_registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  ytd_registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_greece_seaa_brand_ym
  ON greece.seaa__ytd_registrations_by_brand (year, month);

-- Hong Kong: hkevdb
CREATE TABLE IF NOT EXISTS hong_kong.hkevdb__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hong_kong_hkevdb_brand_ym
  ON hong_kong.hkevdb__registrations_by_brand (year, month);

CREATE TABLE IF NOT EXISTS hong_kong.hkevdb__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hong_kong_hkevdb_model_ym
  ON hong_kong.hkevdb__registrations_by_model (year, month);

-- Israel: car_importers_evs
CREATE TABLE IF NOT EXISTS israel.car_importers_evs__ytd_registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  ytd_electric_registrations INTEGER NOT NULL,
  ytd_hybrid_registrations INTEGER NOT NULL,
  ytd_plugin_registrations INTEGER NOT NULL,
  ytd_diesel_plugin_registrations INTEGER NOT NULL,
  ytd_registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_israel_car_importers_evs_brand_ym
  ON israel.car_importers_evs__ytd_registrations_by_brand (year, month);

-- Japan: jaia
CREATE TABLE IF NOT EXISTS japan.jaia__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_japan_jaia_brand_ym
  ON japan.jaia__registrations_by_brand (year, month);

-- Netherlands: bovag
CREATE TABLE IF NOT EXISTS netherlands.bovag__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_netherlands_bovag_model_ym
  ON netherlands.bovag__registrations_by_model (year, month);

-- Norway: ofv_api
CREATE TABLE IF NOT EXISTS norway.ofv_api__top_30_registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_norway_ofv_api_brand_ym
  ON norway.ofv_api__top_30_registrations_by_brand (year, month);

CREATE TABLE IF NOT EXISTS norway.ofv_api__top_30_registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_norway_ofv_api_model_ym
  ON norway.ofv_api__top_30_registrations_by_model (year, month);

-- South Korea: kaida
CREATE TABLE IF NOT EXISTS south_korea.kaida__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_south_korea_kaida_brand_ym
  ON south_korea.kaida__registrations_by_brand (year, month);

-- Spain: anfac
CREATE TABLE IF NOT EXISTS spain.anfac__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_spain_anfac_brand_ym
  ON spain.anfac__registrations_by_brand (year, month);

CREATE TABLE IF NOT EXISTS spain.anfac__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_spain_anfac_model_ym
  ON spain.anfac__registrations_by_model (year, month);

-- Sweden: mobilitysweden
CREATE TABLE IF NOT EXISTS sweden.mobilitysweden__registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sweden_mobilitysweden_model_ym
  ON sweden.mobilitysweden__registrations_by_model (year, month);

-- Switzerland: autoswiss
CREATE TABLE IF NOT EXISTS switzerland.autoswiss__ytd_registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  ytd_registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_switzerland_autoswiss_model_ym
  ON switzerland.autoswiss__ytd_registrations_by_model (year, month);

-- Turkey: osd
CREATE TABLE IF NOT EXISTS turkey.osd__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_turkey_osd_brand_ym
  ON turkey.osd__registrations_by_brand (year, month);

-- UK: smmt, smmt_model
CREATE TABLE IF NOT EXISTS uk.smmt__registrations_by_brand (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  brand TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  market_share NUMERIC,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_uk_smmt_brand_ym
  ON uk.smmt__registrations_by_brand (year, month);

CREATE TABLE IF NOT EXISTS uk.smmt_model__top_10_registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_uk_smmt_model_monthly_ym
  ON uk.smmt_model__top_10_registrations_by_model (year, month);

CREATE TABLE IF NOT EXISTS uk.smmt_model__top_10_ytd_registrations_by_model (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  model TEXT NOT NULL,
  registrations INTEGER NOT NULL,
  extracted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_uk_smmt_model_ytd_ym
  ON uk.smmt_model__top_10_ytd_registrations_by_model (year, month);

-- Down Migration

DROP TABLE IF EXISTS uk.smmt_model__top_10_ytd_registrations_by_model;
DROP TABLE IF EXISTS uk.smmt_model__top_10_registrations_by_model;
DROP TABLE IF EXISTS uk.smmt__registrations_by_brand;
DROP TABLE IF EXISTS turkey.osd__registrations_by_brand;
DROP TABLE IF EXISTS switzerland.autoswiss__ytd_registrations_by_model;
DROP TABLE IF EXISTS sweden.mobilitysweden__registrations_by_model;
DROP TABLE IF EXISTS spain.anfac__registrations_by_model;
DROP TABLE IF EXISTS spain.anfac__registrations_by_brand;
DROP TABLE IF EXISTS south_korea.kaida__registrations_by_brand;
DROP TABLE IF EXISTS norway.ofv_api__top_30_registrations_by_model;
DROP TABLE IF EXISTS norway.ofv_api__top_30_registrations_by_brand;
DROP TABLE IF EXISTS netherlands.bovag__registrations_by_model;
DROP TABLE IF EXISTS japan.jaia__registrations_by_brand;
DROP TABLE IF EXISTS israel.car_importers_evs__ytd_registrations_by_brand;
DROP TABLE IF EXISTS hong_kong.hkevdb__registrations_by_model;
DROP TABLE IF EXISTS hong_kong.hkevdb__registrations_by_brand;
DROP TABLE IF EXISTS greece.seaa__ytd_registrations_by_brand;
DROP TABLE IF EXISTS germany.kba__registrations_by_model;
DROP TABLE IF EXISTS france.pfa_brand__registrations_by_brand;
DROP TABLE IF EXISTS france.pfa__top_100_ytd_registrations_by_model;
DROP TABLE IF EXISTS europe.acea__eu_efta_uk_registrations_by_brand;
DROP TABLE IF EXISTS czech_republic.sdacia__registrations_by_model;
DROP TABLE IF EXISTS czech_republic.sdacia__registrations_by_brand;
DROP TABLE IF EXISTS belgium.febiac__registrations_by_brand;

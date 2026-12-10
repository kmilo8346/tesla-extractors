# Estado de los extractores

**Listo:** extractor reparado y validado, con data hasta el último mes publicado.
Cómo reparar: `.agents/skills/reparar-extractor/SKILL.md`.

| País          | Fuente                                                             | Estado    | Último mes en tesla-data | PRs / notas                                                                             |
| ------------- | ------------------------------------------------------------------ | --------- | ------------------------ | --------------------------------------------------------------------------------------- |
| Alemania      | kba                                                                | Listo     | 2026-10                  | extractors #3, data #9                                                                  |
| Australia     | electricvehiclecouncil                                             | Pendiente | 2024-11                  |                                                                                         |
| Austria       | statistik_provisional, statistik_total                             | Pendiente | 2025-04 / 2025-03        |                                                                                         |
| Bélgica       | febiac                                                             | Listo     | 2026-10                  | extractors #1, data #1                                                                  |
| Chequia       | sdacia                                                             | Listo     | 2026-10                  | data #2, #3                                                                             |
| China         | cnev_tesla_export, cnev_tesla_retail, cnev_tesla_retail_and_export | Pendiente | 2025-03                  | requiere `CNEV_DATA_USERNAME` / `CNEV_DATA_PASSWORD`                                    |
| Corea del Sur | kaida                                                              | Listo     | 2026-10                  | data #7                                                                                 |
| Dinamarca     | mobility                                                           | Pendiente | 2025-03                  | diagnóstico inicial: extractor roto                                                     |
| España        | anfac                                                              | Listo     | 2026-10                  | extractors #5, data #11                                                                 |
| Europa        | acea                                                               | Pendiente | 2025-03                  | diagnóstico inicial: la página ya no lista los meses antiguos                           |
| Finlandia     | aut                                                                | Pendiente | 2025-04                  |                                                                                         |
| Francia       | pfa, pfa_brand                                                     | Listo     | 2026-10                  | extractors #4, data #10                                                                 |
| Grecia        | seaa                                                               | Listo     | 2026-10                  | data #4                                                                                 |
| Holanda       | bovag                                                              | Listo     | 2026-10                  | extractors #7, data #12                                                                 |
| Hong Kong     | hkevdb                                                             | Listo     | 2026-10                  | data #5                                                                                 |
| Irlanda       | beepbeep                                                           | Pendiente | 2025-04                  |                                                                                         |
| Islandia      | samgongustofa                                                      | Pendiente | 2025-03                  |                                                                                         |
| Israel        | car_importers_evs                                                  | Listo     | 2026-10                  | extractors #8, data #13; meses de años anteriores (salvo diciembre) se descargan a mano |
| Italia        | unrae, unrae_brand                                                 | Pendiente | 2025-03                  |                                                                                         |
| Japón         | jaia                                                               | Listo     | 2026-10                  | data #6                                                                                 |
| Luxemburgo    | lustat                                                             | Pendiente | 2025-03                  | diagnóstico inicial: extractor roto                                                     |
| Malasia       | datagov                                                            | Pendiente | 2025-03                  |                                                                                         |
| Noruega       | ofv, ofv_api                                                       | Listo     | 2026-10                  | ofv deshabilitado (Power BI hasta 2026-08); data #15                                    |
| Nueva Zelanda | mia, mia_model, mia_model_v2                                       | Pendiente | 2025-03                  |                                                                                         |
| Polonia       | pzpm                                                               | Pendiente | 2025-03                  | diagnóstico inicial: cambió el HTML                                                     |
| Portugal      | autoinforma                                                        | Pendiente | 2025-04                  |                                                                                         |
| Reino Unido   | smmt, smmt_model                                                   | Listo     | 2026-11                  | smmt: #12/#17; smmt_model: #14/#19 (completo 2025-04..2026-11 desde notas mensuales)     |
| Rumania       | apia                                                               | Pendiente | 2025-03                  |                                                                                         |
| Singapur      | lta                                                                | Pendiente | 2025-03                  |                                                                                         |
| Suecia        | mobilitysweden                                                     | Listo     | 2026-10                  | extractors #11, data #16                                                                |
| Suiza         | autoswiss                                                          | Listo     | 2026-10                  | extractors #9, data #14                                                                 |
| Tailandia     | autolifethailand                                                   | Pendiente | 2024-12                  | requiere `OPENAI_API_KEY` (OCR)                                                         |
| Turquía       | osd                                                                | Listo     | 2026-10                  | extractors #2, data #8                                                                  |
| USA           | motor_intelligence                                                 | Pendiente | 2025-04                  |                                                                                         |

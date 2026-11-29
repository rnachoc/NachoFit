# Data Licenses & Attributions

The compiled openCalory food catalog artifacts (`food-catalog.db` and `food-catalog.db.gz`, both Core and Expanded packs) are distributed under the **Open Database License (ODbL) v1.0** (<https://opendatacommons.org/licenses/odbl/1-0/>) because they combine and deduplicate open datasets including ODbL-licensed sources (OpenNutrition and Open Food Facts).

> **Commercial API Policy:** openCalory NEVER scrapes, dumps, or compiles proprietary/commercial APIs (such as FatSecret, Edamam, or Nutritionix) into offline catalog artifacts.

## Built-In Core Catalog Sources (Current Build)

The committed Core catalog (`public/data/food-catalog.db.gz`, 130,362 deeply deduplicated foods from 170,051 raw records) compiles and deduplicates the following open datasets:

| Dataset | Publisher / Maintainer | License | Region | Raw Records Contributed |
| --- | --- | --- | --- | --- |
| **USDA FoodData Central** (Foundation Foods, SR Legacy, FNDDS, Branded Foods) | U.S. Department of Agriculture, Agricultural Research Service | **CC0 1.0 / Public Domain** | US / Global | 38,493 (307 Foundation, 7,767 SR Legacy, 5,419 FNDDS, 25,000 Branded) |
| **Canadian Nutrient File (CNF)** | Health Canada | **Open Government Licence – Canada** (<https://open.canada.ca/en/open-government-licence-canada>) | CA | 5,684 |
| **Open Food Facts** | Open Food Facts Association & Contributors | **ODbL-1.0** (<https://opendatacommons.org/licenses/odbl/1-0/>) | Global (24 regions: SEA, East Asia, EU, Oceania, Americas, India) | 125,551 |
| **openCalory Curated Regional & Restaurant Packs** (`data/curated/*.json`) | openCalory Contributors | **ODbL-1.0 / CC0-1.0** | PH, SEA, East Asia, Global | 323 |

## All Supported Upstream Dataset Attributions (Core & Expanded)

| Dataset | Publisher / Maintainer | License | Region | Notes |
| --- | --- | --- | --- | --- |
| **USDA FoodData Central** (Foundation Foods, SR Legacy, FNDDS, Branded Foods) | U.S. Department of Agriculture, Agricultural Research Service | **CC0 1.0 / Public Domain** | US / Global | Laboratory-analyzed whole foods, survey foods, and label data (<https://fdc.nal.usda.gov/>). |
| **OpenNutrition Dataset** | OpenNutrition Contributors | **ODbL-1.0** | Global | Everyday, grocery, prepared, and restaurant nutrition data (<https://www.opennutrition.app/>). |
| **Open Food Facts** | Open Food Facts Association & Contributors | **ODbL-1.0** | Global (SEA, East Asia, EU, Oceania, Americas) | Crowdsourced packaged food barcodes & nutrition facts (<https://world.openfoodfacts.org/>). |
| **FoodRepo (OpenFood.ch)** | EPFL Digital Epidemiology Lab | **CC BY 4.0** | CH / EU | Barcoded packaged food nutrition database (<https://www.foodrepo.org/>). |
| **Canadian Nutrient File (CNF)** | Health Canada | **Open Government Licence – Canada** | CA | Official Canadian food composition database. |
| **UK CoFID (McCance & Widdowson)** | Public Health England / Quadram Institute | **Open Government Licence v3.0** | GB | Composition of Foods Integrated Dataset. |
| **AUSNUT / Australian Food Composition Database** | Food Standards Australia New Zealand (FSANZ) | **CC BY 4.0** | AU | Official Australian nutrient composition tables. |
| **Japan MEXT Standard Tables of Food Composition** | Ministry of Education, Culture, Sports, Science and Technology (Japan) | **CC BY 4.0 / Japanese Government Open Data** | JP | Official Japanese food composition tables. |
| **Germany BLS 4.0 (Bundeslebensmittelschlüssel)** | Max Rubner-Institut (MRI) | **CC BY 4.0** | DE | German Nutrient Data Base. |
| **France ANSES-Ciqual** | Agence nationale de sécurité sanitaire (ANSES) | **Licence Ouverte / Open Licence v2.0** | FR | French food composition table (<https://ciqual.anses.fr/>). |
| **Netherlands NEVO** | RIVM (National Institute for Public Health and the Environment) | **CC0 / Public Domain** | NL | Dutch Food Composition Database. |
| **Denmark Frida** | DTU National Food Institute | **CC BY 4.0** | DK | Danish Food Composition Databank (<https://frida.fooddata.dk/>). |
| **Sweden Livsmedelsverket** | Swedish Food Agency | **CC BY 4.0 / Public Data** | SE | Official Swedish food composition database. |
| **Brazil TBCA / TACO** | NEPA-UNICAMP / USP | **Open Academic / CC BY** | BR | Brazilian Table of Food Composition. |
| **India Anuvaad INDB / NIN IFCT** | National Institute of Nutrition (ICMR) / Anuvaad Contributors | **CC BY 4.0** | IN | Indian Nutrient Databank & Indian Food Composition Tables. |
| **NYC DOHMH MenuStat** | New York City Department of Health and Mental Hygiene | **Public Domain** | US | Chain restaurant menu item nutrition dataset (<https://www.menustat.org/>). |
| **OpenNosh** | OpenNosh Community | **CC0 1.0** | Global | Community-curated open nutrition packs. |
| **openCalory Curated Regional & Restaurant Packs** (`data/curated/*.json`) | openCalory Contributors | **ODbL-1.0 / CC0-1.0** | PH, SEA, East Asia, Global | Hand-curated regional dishes, staples, and chain menu items. |

## Reproducing or Extending the Catalog

- Unified built-in catalog (committed): `npm run food-db:build`

## Catálogo de ejercicios — exercemus/exercises (MIT)

- Fuente: https://github.com/exercemus/exercises
- Licencia: MIT License, Copyright (c) 2022 exercemus.
- Uso en Nacho Fit: `public/data/exercises.json`, generado con
  `node scripts/build-exercise-catalog.mjs <exercises.json>`. Se conservan nombre,
  categoría, equipo, músculos e instrucciones (en inglés) y se añaden nombres en
  español para los ejercicios más habituales.

```
MIT License

Copyright (c) 2022 exercemus

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

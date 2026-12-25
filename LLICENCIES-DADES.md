# Llicències i atribucions

Aquest repositori separa la llicència del codi de la llicència de les dades i dels continguts
de tercers. Les atribucions també es mostren a la pàgina `/credits/` de la web.

## Codi

El codi de la web, el pipeline i els scripts es publiquen sota la llicència **MIT**. El text complet
és a [`LICENSE`](LICENSE).

## Dades obertes de l'Ajuntament de Barcelona

Els datasets següents són d'Open Data de l'Ajuntament de Barcelona i es publiquen amb llicència
**CC BY 4.0**. Cal atribuir l'Ajuntament de Barcelona i citar el dataset original:

- `arbrat-viari`, `arbrat-zona` i `arbrat-parcs` (inventaris trimestrals de l'arbrat).
- `20170706-districtes-barris` (cartografia oficial de districtes i barris).
- `pad_mdbas` (padró municipal 2026 i 2022 per barris i seccions censals).
- `pad_mdbas_edat-1` (padró municipal 2018 per edat, barri i secció censal).
- `arbres-interes-local` (arbres d'interès local).
- `espais-verds-publics` (espais verds públics de més de 0,5 ha, 2019).
- `deficit-proximitat-espai-verd` (dèficit de proximitat a l'espai verd, 2018).
- `precipitacio-hist-bcn` i `temperatures-hist-bcn` (sèries climàtiques de Barcelona,
  Meteocat/Meteo.cat publicades a Open Data BCN).
- `mapes-immissio-qualitat-aire` (immissió de NO₂, PM10 i PM2,5 per tram de carrer, 2024).
- `poblacio-exposada-mapa-estrategic-soroll` (població exposada al soroll, 2022).
- `aforaments-descriptiu` i `aforaments-detall` (aforaments de mobilitat, 2025).

Els agregats generats a `public/data/` (JSON, GeoJSON i PMTiles) són obres derivades d'aquestes
dades i es mantenen sota **CC BY 4.0**, amb la mateixa atribució a l'Ajuntament de Barcelona.
Les dades de referència descarregades a `dades/` i `data-raw/` no es versionen.

## Viquipèdia i Wikimedia Commons

La llista d'arbres monumentals de Catalunya (secció del Barcelonès), els textos descriptius i les
imatges associades de les fitxes d'arbres notables provenen de la Viquipèdia en català i de
Wikimedia Commons i estan sota **CC BY-SA 4.0**, amb l'autoria i la llicència indicades a cada
fitxa i a cada imatge. Aquests continguts no es relliguen en fitxers derivats sota una altra
llicència; cada imatge conserva la seva llicència i atribució.

## Cartografia i geocodificació

- OpenStreetMap: dades sota **ODbL 1.0** (© OpenStreetMap contributors).
- CARTO: tiles i estil segons les atribucions de CARTO.
- Nominatim: cerca d'adreces sobre dades d'OpenStreetMap.

## Programari de tercers

- Astro — MIT.
- MapLibre GL JS — BSD-3-Clause.
- PMTiles — BSD-3-Clause.

## Citació recomanada

Si reutilitzes les dades o els agregats, cita la font original i aquesta web, per exemple:

> Arbrat de Barcelona (2026). *Arbrat de Barcelona: evolució 2018–2026*. Dades obertes de
> l'Ajuntament de Barcelona (CC BY 4.0). https://papersvells.github.io/arbrat-barcelona/

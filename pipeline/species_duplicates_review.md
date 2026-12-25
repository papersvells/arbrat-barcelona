# Revisió de duplicats d'espècies (2026-12-24)

> **Decisions aplicades el 2026-12-24:** grups **A i B**. S'han aplicat les 34 fusions clares del grup A i les del grup B (B01 només `pinus austriaca`, B04, B05, B06 només `var. tristis`, B08 i B10); B02, B03, B07 i B09 i el grup C es mantenen separats. Resultat: **670 espècies reals** (abans 714).

> **Ampliació temporal 2026-12-25:** una revisió de les sèries trimestrals (no només dels totals del darrer trimestre) ha detectat canvis de nom i reclassificacions concentrats al 2023_1T. S'han afegit 10 fusions noves a `pipeline/species_synonyms.json` i s'han documentat els salts no fusionats a `pipeline/species_notes.json`. Resultat: **660 espècies reals** (670 → 660; `species_timeseries.json` té 670 claus amb els 10 marcadors).
>
> | Cas temporal | Decisió |
> |---|---|
> | `acer campestre 'fastigiata'` → `'pyramidale'` (2023_1T) | Fusionat (substitueix C10) |
> | `ulmus 'sapporo autumn gold'` → `ulmus resista® 'sapporo autumn gold'` (2023_1T) | Fusionat |
> | `ulmus pumila 'umbraculifera'` → `ulmus minor 'umbraculifera'` (2023_1T) | Fusionat (cultivar reclassificat) |
> | `acer acer japonicus` → `acer japonicus` | Fusionat (errada de gènere) |
> | `fraxinus berlanderiana` → `fraxinus berlandieriana` (2023_1T) | Fusionat (ortografia) |
> | `fraxinus ornus 'obelisk'` → `obelisk®` (2023_1T) | Fusionat (nom comercial) |
> | `malus everest` → `malus perpetu® 'evereste'` (2023_1T) | Fusionat (nom comercial) |
> | `butia capitata` → `butia odorata` (2023_1T) | Fusionat (substitueix B03) |
> | `crataegus x ruscinonensis` → `crataegus x sinaica` (2023_1T) | Fusionat (sinònim) |
> | `ligustrum japonicum 'excelsum superbum'` → `ligustrum lucidum 'excelsum superbum'` (2023_1T) | Fusionat (cultivar reclassificat) |
> | `morus australis 'fruitless'` → `morus alba 'fruitless'` (2023_1T–2024_1T) | Fusionat (etiquetatge temporal) |
> | `ulmus minor` → `ulmus pumila` (2023_4T, ~450 exemplars) | No fusionat; nota a totes dues fitxes |
> | `bauhinia forficata` → subsp. `pruinosa` (2023_1T) | No fusionat; nota (B07 pendent) |
> | `robinia pseudoacacia 'casque rouge'` → `robinia x margaretta 'pink cascade'` (2023_1T) | No fusionat; nota (C09 pendent) |
> | `washingtonia sp` ↔ `washingtonia x filibusta` (2023_1T–2024_2T) | No fusionat; nota |
> | `hesperocyparis glabra 'glauca'` → `hesperocyparis arizonica` (2025_2T) | No fusionat; nota (B09 relacionat) |
> | `pinus nigra` → subsp. `salzmannii` (2020_1T) | No fusionat; nota (B01 relacionat) |
>
> `quality_report.json` inclou la llista `species_temporal_swaps` per detectar automàticament aquest patró en futures execucions. Nota: `callistemon citrinus 'splendens'` i `melaleuca citrina` no es fusionen perquè són cultivar i espècie (rang diferent) de la mateixa planta.

Generada a partir de `public/data/species_timeseries.json` i `public/data/species_origin.json`. Recomptes de l'últim trimestre disponible (`2026_3T`) i origen/invasora segons `species_origin.json`. **Cap canvi aplicat encara**: és una llista per decidir cas per cas.

## Estat previ

- Claus reals: **670** després dels grups A i B (`species_origin.json`; inicialment 714); `species_timeseries.json` té **680** perquè inclou 10 marcadors d'inventari.
- Claus úniques: sí; slugs únics: sí (714); noms científics normalitzats sense duplicats exactes: sí.
- Equivalències ja aplicades pel pipeline: **24** entrades a `pipeline/species_synonyms.json` (errates, cometes, ordres de cultivar, etc.).
- A sota hi ha els grups candidats detectats automàticament (noms catalans coincidents, mateix epítet/gènere antic, cultivars o variants ortogràfiques). **Les categories A/B/C són una proposta, no una decisió presa.**

## Classificació proposada

- **A — Fusionar clarament**: mateix tàxon amb nomenclatura, gènere o ortografia diferent.
- **B — Decidir**: cal revisió taxonòmica o de criteri (espècie vs subespècie/forma, híbrid, cultivar dubtós).
- **C — Mantenir separats**: espècies o cultivars diferents encara que comparteixin nom vulgar.

## A — Fusionar clarament

| ID | Claus (exemplars 2026_3T · origen) | Proposta | Notes |
|---|---|---|---|
| A01 | `prunus amygdalus` (368 · autoctona · no invasora)<br>`prunus dulcis` (0 · desconeguda) | Fusionar a `prunus dulcis` (o mantenir `prunus amygdalus` com a canònic); origen `autoctona` | Sinònims: ametller. |
| A02 | `heptapleurum arboricola` (0 · desconeguda)<br>`schefflera arboricola` (0 · desconeguda)<br>`heptapleurum arboricola 'gold capella'` (0 · desconeguda)<br>`schefflera arboricola 'gold capella'` (0 · desconeguda) | Fusionar a `heptapleurum arboricola` i al seu cultivar `'gold capella'` | Gènere actualitzat; els dos cultivars també són la mateixa planta. |
| A03 | `heptapleurum actinophyllum` (20 · desconeguda)<br>`schefflera actinophylla` (0 · desconeguda) | Fusionar a `heptapleurum actinophyllum` | Gènere actualitzat; 20 exemplars al darrer trimestre. |
| A04 | `plerandra elegantissima` (0 · desconeguda)<br>`schefflera elegantissima` (0 · desconeguda) | Fusionar a `plerandra elegantissima` | Sinònim de gènere; tots dos a 0 al darrer trimestre. |
| A05 | `acacia caven` (0 · desconeguda)<br>`vachellia caven` (3 · desconeguda) | Fusionar a `vachellia caven` | Sinònim de gènere; origen `desconeguda` en tots dos. |
| A06 | `tecoma capensis` (0 · desconeguda)<br>`tecomaria capensis` (3 · desconeguda) | Fusionar a `tecoma capensis` | Sinònim de gènere. |
| A07 | `acca sellowiana` (0 · desconeguda)<br>`feijoa sellowiana` (1 · desconeguda) | Fusionar a `acca sellowiana` | Sinònim de gènere; guaiaba del Brasil. |
| A08 | `cormus domestica` (64 · autoctona · no invasora)<br>`sorbus domestica` (0 · desconeguda) | Fusionar a `cormus domestica`; origen `autoctona` | Sinònim de gènere; `sorbus domestica` té origen `desconeguda` i 0 exemplars. |
| A09 | `photinia nussia` (0 · desconeguda)<br>`stranvaesia nussia` (13 · desconeguda) | Fusionar a `photinia nussia` (confirmar gènere acceptat) | Sinònim de gènere; origen `desconeguda` en tots dos. |
| A10 | `citrus trifoliata` (5 · desconeguda)<br>`poncirus trifoliata` (0 · desconeguda) | Fusionar a `citrus trifoliata` | Sinònim de gènere; taronger trifoliat. |
| A11 | `citrus aurantiifolia` (0 · desconeguda)<br>`citrus x aurantiifolia` (3 · desconeguda) | Fusionar a `citrus x aurantiifolia` | Marca d'híbrid `x` absent en una variant; llimera. |
| A12 | `citrus limon` (0 · desconeguda)<br>`citrus x limon` (11 · desconeguda) | Fusionar a `citrus x limon` | Marca d'híbrid `x` absent en una variant; llimoner. |
| A13 | `citrus deliciosa` (0 · desconeguda)<br>`citrus reticulata` (8 · desconeguda)<br>`citrus x deliciosa` (4 · desconeguda) | Fusionar a `citrus reticulata` | Mandariner: tres claus per al mateix tàxon/cultiu; `deliciosa` i `x deliciosa` a 0/4 exemplars. |
| A14 | `olea europaea` (2660 · autoctona · no invasora)<br>`olea europaea var. europaea` (0 · autoctona · no invasora) | Fusionar la varietat autònima a `olea europaea`; mantenir `olea europaea var. sylvestris` (Ullastre) separat | Varietat nominal autònima; 2.660 exemplars a l'espècie. |
| A15 | `washingtonia filifera var. robusta` (2866 · exotica · no invasora)<br>`washingtonia robusta` (0 · desconeguda) | Fusionar a `washingtonia robusta`; origen `exotica` | Antiga combinació `var. robusta`; `washingtonia filifera` és una altra espècie. |
| A16 | `ulmus pumila` (3770 · exotica · invasora)<br>`ulmus pumila var. arborea` (0 · exotica · invasora) | Fusionar `var. arborea` a `ulmus pumila`; mantenir els cultivars (`'pinnatoramosa'`, `'latifolia'`, `'umbraculifera'`) separats | La varietat arbòria sembla sinònima; el cultivar pinnatoramosa és una forma cultivada. |
| A17 | `ulmus 'dodoens'` (4 · desconeguda)<br>`ulmus x dodoens` (0 · desconeguda) | Fusionar a `ulmus x dodoens` | Marca d'híbrid absent; om d'Holanda. |
| A18 | `acer x freemanii 'autumn blaze'` (0 · hibrida · no invasora)<br>`acer x freemanii autumn blaze® 'jeffersred'` (566 · desconeguda) | Fusionar a un sol cultivar (`acer x freemanii 'autumn blaze'` o `'jeffersred'`) | El nom comercial i el nom de cultivar es refereixen al mateix arbre; 566 exemplars. |
| A19 | `schinus areira` (1 · desconeguda)<br>`schinus molle var. areira` (0 · exotica · no invasora) | Fusionar a `schinus areira`; mantenir `schinus molle` separat | Sinònims de pebrer bord comú; `schinus molle` (1.131) és una altra espècie. |
| A20 | `schinus longifolia` (2 · desconeguda)<br>`schinus longifolius` (0 · desconeguda) | Unificar a `schinus longifolius` | Diferència de gènere/ortografia; 2 exemplars. |
| A21 | `schinus lentiscifolia` (37 · desconeguda)<br>`schinus lentiscifolius` (0 · desconeguda) | Unificar a `schinus lentiscifolius` | Diferència de gènere/ortografia; 37 exemplars. |
| A22 | `schinus terebinthifolia` (33 · desconeguda)<br>`schinus terebinthifolius` (0 · desconeguda) | Unificar a `schinus terebinthifolia` (o grafia acceptada) | Diferència de gènere/ortografia; 33 exemplars. |
| A23 | `schinus terebinthifolia var. rhoifolia` (5 · desconeguda)<br>`schinus terebinthifolius var. rhoifolius` (0 · desconeguda) | Unificar la variant a la mateixa grafia que l'espècie | Diferència de gènere/ortografia; 5 exemplars. |
| A24 | `morus bombycis` (0 · desconeguda)<br>`morus kagayamae` (168 · exotica · no invasora) | Fusionar a `morus kagayamae` | Sinònims; 168 exemplars a `kagayamae`. |
| A25 | `cassia surattensis` (0 · desconeguda)<br>`senna surattensis` (1 · desconeguda) | Fusionar a `senna surattensis` | Sinònim de gènere; 1 exemplar. |
| A26 | `cedrela sinensis` (0 · desconeguda)<br>`toona sinensis` (6 · desconeguda) | Fusionar a `toona sinensis` | Sinònim de gènere; 6 exemplars. |
| A27 | `austrocylindropuntia subulata` (0 · desconeguda)<br>`opuntia subulata` (0 · desconeguda) | Fusionar a `austrocylindropuntia subulata` | Sinònim de gènere; tots dos a 0. |
| A28 | `cupressus glabra` (0 · desconeguda)<br>`hesperocyparis glabra` (55 · exotica · no invasora) | Fusionar a `hesperocyparis glabra`; origen `exotica` | Gènere actualitzat; `cupressus glabra` té origen `desconeguda`. |
| A29 | `cupressus glabra 'glauca'` (0 · desconeguda)<br>`hesperocyparis glabra 'glauca'` (0 · exotica · no invasora) | Fusionar a `hesperocyparis glabra 'glauca'`; origen `exotica` | Mateix cultivar amb gènere antic/nou. |
| A30 | `cupressus macrocarpa` (0 · desconeguda)<br>`hesperocyparis macrocarpa` (106 · exotica · no invasora) | Fusionar a `hesperocyparis macrocarpa`; origen `exotica` | Gènere actualitzat; `cupressus macrocarpa` té origen `desconeguda`. |
| A31 | `cupressus macrocarpa 'compacta'` (0 · desconeguda)<br>`hesperocyparis macrocarpa 'compacta'` (1 · exotica · no invasora) | Fusionar a `hesperocyparis macrocarpa 'compacta'`; origen `exotica` | Mateix cultivar amb gènere antic/nou. |
| A32 | `cupressus x leylandii` (0 · desconeguda)<br>`cuprocyparis x leylandii` (0 · desconeguda)<br>`x hesperotropsis leylandii` (95 · hibrida · no invasora) | Fusionar a `x hesperotropsis leylandii`; origen `hibrida` | Tres gèneres per al mateix híbrid; el nom actual és el d'`x hesperotropsis` (95 exemplars). |
| A33 | `cupressus funebris` (0 · desconeguda)<br>`cupressus pendula` (7 · desconeguda) | Fusionar a `cupressus pendula` | Sinònims; xiprer fúnebre, 7 exemplars a `pendula`. |
| A34 | `cupressus sempervirens 'horizontalis'` (0 · autoctona · no invasora)<br>`cupressus sempervirens f. horizontalis` (12 · autoctona · no invasora) | Unificar a `cupressus sempervirens 'horizontalis'` | Cultivar i forma escrites com dues claus; 12 exemplars. |

## B — Decidir

| ID | Claus (exemplars 2026_3T · origen) | Proposta | Notes |
|---|---|---|---|
| B01 | `pinus austriaca` (0 · desconeguda)<br>`pinus nigra` (18 · desconeguda)<br>`pinus nigra subsp. nigra` (1 · desconeguda)<br>`pinus nigra subsp. salzmannii` (35 · desconeguda) | `pinus austriaca` és sinònim clar de `pinus nigra subsp. nigra` (A); decidir si els registres a nivell d'espècie (`pinus nigra`, 18) s'assignen a `subsp. salzmannii` (35) o es manté l'espècie | Grup del pinassa/pi d'Àustria; no fusionar a cegues les subespècies. |
| B02 | `gleditsia triacanthos` (1483 · exotica · no invasora)<br>`gleditsia triacanthos f. inermis` (1387 · exotica · no invasora) | Decidir si `f. inermis` (forma sense espines) es manté com a tàxon separat o es fusiona | 1.483 vs 1.387 exemplars; decisió de criteri de detall, no error de format. |
| B03 | `butia capitata` (14 · desconeguda)<br>`butia odorata` (53 · desconeguda) | Revisar bibliografia abans de fusionar | Bútia: `odorata` i `capitata` sovint es confonen; 14 vs 53 exemplars. *(Fusionat a `butia odorata` el 2026-12-25 pel canvi de nom del 2023_1T.)* |
| B04 | `dracaena concinna` (0 · desconeguda)<br>`dracaena concinna 'kunth'` (0 · desconeguda) | Revisar si `'kunth'` és un cultivar real o una citació d'autor mal entrada | Possible duplicat de format; tots dos a 0. |
| B05 | `ficus binnendijkii` (0 · desconeguda)<br>`ficus binnendykii 'alii'` (5 · desconeguda)<br>`ficus maclellandii 'alii'` (5 · desconeguda) | Fusionar els dos cultivars `'alii'` (A) a `ficus maclellandii 'alii'`; decidir si `ficus binnendijkii` és la mateixa espècie o una espècie propera | 5 exemplars a cadascun dels `'alii'`; cal comprovar si són registres duplicats de les mateixes ubicacions. |
| B06 | `yucca gloriosa` (0 · desconeguda)<br>`yucca gloriosa var. recurvifolia` (0 · desconeguda)<br>`yucca gloriosa var. tristis` (0 · desconeguda) | Revisar sinonímia de les varietats de `yucca gloriosa` | Les dues varietats comparteixen nom català; tots a 0 al darrer trimestre. |
| B07 | `bauhinia forficata` (14 · desconeguda)<br>`bauhinia forficata subsp. pruinosa` (30 · desconeguda) | Decidir si els registres a nivell d'espècie i subespècie s'unifiquen | 14 vs 30 exemplars; `bauhinia variegata 'candida'` és una altra espècie i es manté separada. |
| B08 | `salix babylonica 'tortuosa'` (10 · desconeguda)<br>`salix matsudana 'tortuosa'` (0 · desconeguda) | Revisar nomenclatura del salze tortuós abans de fusionar | Possible sinònim de cultivar; 10 vs 0 exemplars. |
| B09 | `hesperocyparis glabra` (55 · exotica · no invasora)<br>`hesperocyparis arizonica` (53 · desconeguda) | Decidir si `hesperocyparis glabra` i `hesperocyparis arizonica` són espècies diferents o varietats | Xiprer blau d'Arizona (55) vs xiprer d'Arizona (53); relacionat amb el grup Cupressus/Hesperocyparis. |
| B10 | `dimorphotheca 'cannington roy'` (0 · desconeguda)<br>`osteospermum 'cannington roy'` (0 · desconeguda) | Confirmar gènere acceptat i fusionar | Mateix cultivar amb dos gèneres; tots dos a 0. |

## C — Mantenir separats

| ID | Claus (exemplars 2026_3T · origen) | Proposta | Notes |
|---|---|---|---|
| C01 | `platycladus orientalis` (344 · exotica · no invasora)<br>`thuja occidentalis` (55 · exotica · no invasora) | Mantenir separats | Espècies diferents que comparteixen el nom vulgar «arbre de la vida». |
| C02 | `caryota mitis` (0 · desconeguda)<br>`caryota urens` (1 · desconeguda) | Mantenir separats | Dues espècies de palmera de cua de peix. |
| C03 | `pittosporum coriaceum` (1 · desconeguda)<br>`pittosporum tobira` (121 · exotica · no invasora) | Mantenir separats | Espècies diferents de Pittosporum. |
| C04 | `tamarix africana` (114 · autoctona · no invasora)<br>`tamarix chinensis` (11 · desconeguda)<br>`tamarix gallica` (407 · autoctona · no invasora) | Mantenir separats | Tres espècies de tamariu. |
| C05 | `ligustrum japonicum` (511 · exotica · no invasora)<br>`ligustrum lucidum` (5561 · exotica · no invasora) | Mantenir separats | Dues espècies de troana. |
| C06 | `magnolia grandiflora` (2381 · exotica · no invasora)<br>`magnolia liliiflora` (7 · desconeguda) | Mantenir separats | Espècies diferents de magnòlia. |
| C07 | `araucaria cunninghamii` (1 · desconeguda)<br>`casuarina cunninghamiana` (1770 · exotica · no invasora)<br>`casuarina equisetifolia` (11 · desconeguda) | Mantenir separats | Espècies diferents que comparteixen el nom «pi australià». |
| C08 | `yucca aloifolia` (0 · desconeguda)<br>`yucca australis` (0 · desconeguda)<br>`yucca elephantipes` (0 · desconeguda)<br>`yucca faxoniana` (0 · desconeguda)<br>`yucca rostrata` (0 · desconeguda) | Mantenir separats | El nom «yuca» agrupa diverses espècies de Yucca; `yucca gloriosa` es revisa a B06. |
| C09 | `robinia pseudoacacia 'casque rouge'` (0 · exotica · invasora)<br>`robinia x margaretta 'pink cascade'` (14 · desconeguda) | Mantenir separats | Cultivars diferents que comparteixen nom català. |
| C10 | `acer campestre 'fastigiata'` (0 · autoctona · no invasora)<br>`acer campestre 'pyramidale'` (255 · autoctona · no invasora) | Mantenir separats | Cultivars diferents. *(Superat el 2026-12-25: la sèrie temporal mostra un canvi de nom al 2023_1T; fusionat a `'pyramidale'`.)* |
| C11 | `acer saccharinum 'fastigiata'` (0 · exotica · no invasora)<br>`acer saccharinum 'pyramidale'` (9 · exotica · no invasora) | Mantenir separats | Cultivars diferents. |
| C12 | `cedrus deodara` (498 · exotica · no invasora)<br>`cedrus deodara 'pendula'` (9 · exotica · no invasora) | Mantenir separats | Cultivar diferent de l'espècie; no és duplicat. |
| C13 | `salix babylonica` (27 · desconeguda)<br>`salix x sepulcralis` (0 · desconeguda) | Mantenir separats | Espècie i híbrid relacionats amb el mateix nom vulgar «desmai». |
| C14 | `populus tremula` (0 · desconeguda)<br>`populus tremula 'pendula'` (0 · desconeguda) | Mantenir separats | Cultivar diferent de l'espècie; no és duplicat. |
| C15 | `ulmus pumila 'pinnatoramosa'` (40 · exotica · invasora) | Mantenir com a cultivar separat | Cultivar de `ulmus pumila`; ja es fusiona la varietat `arborea` a A16. |

## Altres observacions

- `washingtonia sp` té 32 exemplars i només identificació a nivell de gènere; no és una parella de duplicats, però es podria revisar si s'ha d'assignar a `washingtonia filifera` o `washingtonia robusta`.
- `ficus rubiginosa 'australis'` i `ficus rubiginosa f. glabrescens` són formes/cultivars del mateix gènere; no semblen duplicats exactes de l'espècie base (`ficus rubiginosa`), però caldria confirmar-ho si es vol uniformitzar.
- Hi ha diversos casos de noms vulgars repetits per espècies diferents (p. ex. `yucca`, `pi australià`, `tamariu`, `troana`); no s'han de fusionar sense criteri taxonòmic.

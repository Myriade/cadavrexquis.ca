---
sessionId: session-261213-114839-a07g
---

# Requirements

### Overview & Goals

Add a local command-line tool that extracts chosen `node--film` contents from the Drupal JSON:API and writes them to one JSON file, for use as an A.I. training data set.

Each film record carries every field Drupal returns, each with its French label, plus ready-to-use links to its Vimeo stream and its still image. Fields are grouped into the numbered sections of the Drupal data-entry form, so each value keeps the context a cataloguer sees. The tool is never part of the deployed site.

### Scope

**In scope**

- A Node CLI script, run locally with the credentials already in `.env`.
- Choosing films by nid list, slug list, selection file and field filters, in any combination.
- A cleaned, labelled record per film, covering all 36 attributes and 32 relationships seen on a film node.
- Vimeo link, Vimeo player link and absolute still-image URL on every record.
- Grouping each film's fields into the sections and subsections of the Drupal data-entry form, with each section's label and help text.
- A gitignored output folder, npm scripts, unit tests and a short README section.

**Out of scope**

- Any page, API route or UI in the Next.js app.
- Exporting `node--article` (documents) or `node--page`.
- Downloading the image or video files themselves; only links are exported.
- Changes to `lib/fecthDrupalData.js`, `lib/drupal.ts` or any component.
- Changes to the field labels in `fieldLabels.mjs`, apart from adding one for `title`.
- Splitting section labels into French and English, and exporting widget types.
- `field_comite_d_ethique` and `field_comite_d_ethique_notes`: they are in the form, but the Drupal API does not return them.
- The fields of section `5. Traitement et statut` (`group_5_traitement_et_statut`) and the `Champs hors formulaire` section (`hors_formulaire`): removed from the output at the user's request.

### User Stories

- As the site developer, I want to export an exact list of films by nid or slug, so that I control what goes into a training set.
- As the site developer, I want to select films by collection, thématique, year or visibility, so that I can build thematic data sets without listing ids by hand.
- As the site developer, I want to keep a selection in a file, so that I can regenerate the same data set later.
- As the site developer, I want to preview a selection before exporting, so that I can check it without writing a file.
- As the site developer, I want each film's fields grouped as in the data-entry form, so that the A.I. can tell copy-level data from work-level data.

### Functional Requirements

**Running**

- `npm run export:films -- <selection> [options]` runs the export.
- Running with no selector and no filter prints the help text and exits; exporting everything requires `--all`.

**Selection** (explicit selectors are combined as a union)

| Flag | Meaning |
|---|---|
| `--nid 12,48,103` | Drupal node ids; repeatable. |
| `--slug mon-film,autre-film` | Path aliases; accepts `mon-film`, `/mon-film` or a full `https://cadavrexquis.ca/film/mon-film` URL; repeatable. |
| `--file <path>` | `.txt` with one nid or slug per line (`#` starts a comment), or `.json` shaped `{ "nids": [], "slugs": [] }`. |
| `--all` | Every film. |

**Filters** (combined with AND; applied to the explicit set, or to all films if there is none)

| Flag | Meaning |
|---|---|
| `--collection collection\|cadavre_exquis` | Matches `field_site_collection`. |
| `--thematique "Nom"` | Matches a `field_site_thematique` term name, ignoring case and accents; repeatable, any value matches. |
| `--year 1965` | Exact release year. |
| `--year-from 1950 --year-to 1969` | Release-year range; the year is the first 4-digit number in `field_annees_de_sortie`. |
| `--visible true\|false\|all` | Matches `field_site_visible`; default `true`, like every existing query in the project. |

**Options**

| Flag | Meaning |
|---|---|
| `--out <path>` | Output file; default `exports/films-<YYYYMMDD-HHmmss>.json`. |
| `--dry-run` | Print the selected films (nid, slug, title) and stop. |
| `--concurrency <n>` | Parallel detail requests; default 4. |
| `--compact` | Write minified JSON instead of indented. |
| `--help` | Print usage. |

**Output**

- One JSON file with a `meta` block and a `films` array.
- Every field Drupal returns is present on every record, even when empty, so all records share one schema. The fields of the two excluded sections (see Form structure) are the exception.
- Each field is `{ "label": "<French label>", "value": <cleaned value> }` under its Drupal machine name.
- Taxonomy references become term names; rich text becomes `{ html, text }`; files become absolute URLs.
- Each record has top-level `vimeo` and `photogramme` blocks; either is `null` when the film has none.

**Form structure**

- Each record has a `sections` array in place of the former flat `fields` object.
- Sections follow the form: `0. Pour le site public`, `1. Identification`, `2. Description de la manifestation`, `3. Description de l’œuvre` with its subsections `3.1 Titres`, `3.2 Crédits` and `3.3 Données de production`, `4. Vedettes-matières`, `6. Commentaires`.
- Section `5. Traitement et statut` (`group_5_traitement_et_statut`) is not exported (user request).
- The `Champs hors formulaire` section (`hors_formulaire`) is not exported either (user request), so `body`, `promote` and any field listed in no section are left out.
- The top-level `vimeo` block stays, although its source field `field_url_interne` belongs to section 5.
- Each section has its `id` (the Drupal group name), its `label` exactly as in the form, and its `description`: the form's help text word for word, or `null`.
- Fields sit inside their section, in the form's order.
- `title` appears in section 3.1 as `Titre principal`, and also stays at the top of the record.
- The section tree is the same for every film.

**Reporting**

- Requested nids or slugs that do not exist, or that a filter removed, are listed in the console and in `meta.missing` with the reason.
- If any film still fails to download after retries, the tool exits with a non-zero code and writes no file.

### Non-Functional Requirements

- No new npm dependency; Node 22 built-ins only (`fetch`, `util.parseArgs`, `node:test`).
- Credentials come from `.env` and never appear in the output or the console.
- `exports/` is gitignored, because records contain internal notes and Vimeo links.
- The tool only sends GET requests to Drupal.
- The Netlify build and the site bundle are unaffected.

# Technical Design

### Current Implementation

- `lib/drupal.ts` builds a `NextDrupal` client with Basic auth from `NEXT_PUBLIC_DRUPAL_BASE_URL`, `NEXT_PUBLIC_DRUPAL_USERNAME` and `NEXT_PUBLIC_DRUPAL_PASSWORD`.
- `useFetchUniqueFilm` in `lib/fecthDrupalData.js` fetches one film by UUID with `include` set to the 29 names in `uniqueFilmRelationFields`. It is a React hook that depends on `localforage`, so it cannot be reused from Node.
- `components/filmPage.jsx` holds the French labels (`fieldConfigs` and the primary `<dl>`) and the value-formatting rules (`formatField`).
- `lib/utils.ts` `getVimeoId` extracts the Vimeo id and optional hash from `field_url_interne[0].uri`.
- `lib/fetchNodeMetadata.js` builds the still-image URL as base URL + `field_site_photogramme.uri.url`.
- The public site URL is `https://cadavrexquis.ca` (`app/layout.jsx`), and films live at `/film/<slug>`.

**What one live film node showed** (one authenticated read, field names and types only):

- The JSON:API returns `401` without credentials.
- `useFetchUniqueFilm` leaves two relationships unresolved: `field_site_photogramme` (`file--file`) and `field_type_d_image` (`taxonomy_term--type_image`).
- Ten attributes are never displayed on the site: `field_notes`, `field_emplacements`, `field_statut_legal`, `field_traitement`, `field_credits_notes`, `field_edge_code`, `field_descriptions_autres`, `field_liens_avec_d_autres_films`, `field_titre_attribue`, `field_dates_de_production_estime`.

**The export tool as built**

- `normalizeFilm` in `scripts/export/normalizeFilm.mjs` returns `{ id, nid, title, slug, siteUrl, created, changed, vimeo, photogramme, fields }`.
- `fields` is flat, follows the key order of `FIELD_LABELS` in `scripts/export/fieldLabels.mjs`, and holds 62 fields.
- `scripts/export-films.mjs` collects the normalizer's warnings in a `Set` and prints them after the export.

**What the form display defines** (`.junie/entity_form_display-node.film.default.yaml`, parsed and compared with one 4-film export)

- `third_party_settings.field_group` holds 10 groups, all of type `details`: 7 at the top level, and 3 nested in `group_description_de_l_oeuvre_fi`.
- Each group has a `label`, a `weight`, a `children` list and a `format_settings.description`. Three descriptions are not empty.
- In every group, the `children` order equals the weight order of its fields.
- 60 of the 62 exported fields belong to a group. `body` and `promote` are listed under `hidden`.
- `title` is a child of `group_titres`; its widget placeholder is `Titre principal`.
- `field_comite_d_ethique` and `field_comite_d_ethique_notes` are children of `group_5_traitement_et_statut`, but are absent from the export.
- `status` and `uid` are in the form outside any group, and are not exported.

**Not verified**

- Why the API does not return the two `field_comite_d_ethique` fields.
- The total number of films, and whether Drupal honours the `page[limit]: 400` the site uses.
- The value shape of multi-value fields that were empty on the sampled node, such as `field_lieux`, `field_emplacements` and `field_titre_de_serie`.

### Key Decisions

- **Self-contained scripts under `scripts/`, with no imports from `lib/`.** The `lib/` modules pull in React, `localforage` and TypeScript. Keeping the tool outside `app/`, `components/` and `lib/` also keeps it out of the Next.js bundle and lint scope.
- **Native `fetch` with a Basic auth header, not `next-drupal`.** The export needs the raw JSON:API document (`included`, `links.next`), and this exact request style is the one confirmed to work against the live API. It reads the same three env vars as `lib/drupal.ts`.
- **Two phases: a light index, then one detail request per film.** The index makes all four selection methods work client-side with one code path. The detail request mirrors `useFetchUniqueFilm`.
- **Pagination follows `links.next`.** The tool does not rely on the page limit being honoured.
- **The `include` list is discovered, not hard-coded.** It is built from the relationship names of the first selected film, so fields added to Drupal later are exported automatically.
- **Normalization is driven by value shape, not field name.** This covers the fields whose shape could not be observed; an unrecognised shape is passed through unchanged and a warning is printed.
- **`--visible` defaults to `true`.** A film hidden from the site is not exported unless asked for. Explicitly requested films that this removes are reported, not silently dropped.
- **No partial output.** A data set with silently missing films is worse than a failed run.
- **Nested sections replace the flat `fields` object** (chosen by the user). Each film stays self-contained when taken out of the file. `film.fields.<name>` no longer exists.
- **The structure is a static module, `formStructure.mjs`** (chosen by the user). It needs no dependency, and is edited by hand when the Drupal form changes.
- **Help texts are copied word for word.** Only `\r\n` becomes `\n`, and trailing whitespace is removed.
- **`title` is repeated in section 3.1.** That is where the form puts it. Its label, `Titre principal`, is the placeholder of the title widget in the YAML.
- **Sections 5 and `hors_formulaire` are excluded from the output** (requested by the user). Both stay defined in `formStructure.mjs` and are named in `EXCLUDED_SECTION_IDS`, so the module still mirrors the form and the exclusion is one line to change.
- **Fields of an excluded section are dropped without a warning.** A field listed in no section is dropped too, but with a warning, which is how a change to the Drupal form shows up.
- **The top-level `vimeo` block is kept.** The Vimeo link was an explicit requirement of the tool; only the `field_url_interne` entry inside section 5 disappears.
- **A field listed in the form but not returned by Drupal is left out.** Exporting it as `null` would state that it is empty. The console names it once per run.
- **Every section is always emitted.** The tree is the same for every film, even when a section's fields are all empty.

### Proposed Changes

**Phase 1: index and selection**

1. Fetch all films from `/jsonapi/node/film` with sparse fields (`drupal_internal__nid`, `title`, `path`, `field_site_collection`, `field_annees_de_sortie`, `field_site_visible`, `field_site_thematique`) and `include=field_site_thematique`, following `links.next`.
2. Build an index entry per film: `{ id, nid, title, slug, collection, year, visible, thematiques }`.
3. Resolve nids, slugs and the selection file against the index, then apply filters.
4. With `--dry-run`, print the result and stop.

**Phase 2: detail and normalization**

1. Fetch the first selected film without `include` and collect its relationship names, excluding `node_type` and `field_films_relies`.
2. Fetch each selected film from `/jsonapi/node/film/<uuid>?include=<names>`, with the configured concurrency and up to 3 attempts per film.
3. Normalize each response into a record.
4. Resolve `field_films_relies` from the index instead of including full film nodes.

**Value normalization rules**

| Drupal value | Exported value |
|---|---|
| `null`, empty array | Kept as `null` or `[]`. |
| String, number, boolean | Unchanged. |
| Taxonomy term reference | Term name; a string for single-value fields, an array for multi-value fields. |
| Text `{ value, format, processed }` | `{ html, text }`, where `text` is `processed` with tags removed and entities decoded. |
| Link `{ uri, title, options }` | `{ url, title }`. |
| Double field `{ first, second }` | Unchanged. |
| `file--file` reference | `{ url, filename, mime, size, alt, width, height }` with an absolute `url`. |
| `node--film` reference | `{ nid, title, slug, siteUrl }`. |
| `field_site_collection` | Raw value, plus `display`: `Collection` or `Cadavre exquis`. |
| Anything else | Unchanged, with a console warning naming the field. |

**Labels**

`fieldLabels.mjs` maps each machine name to a French label. Since the label revision, the source of truth is the Drupal field label seen in the data-entry form (`.junie/every-fields-with-there-labels.html`), not `components/filmPage.jsx`.

A label departs from the Drupal wording only where the bare label is ambiguous outside the form. The context then comes from the form sections in `.junie/entity_form_display-node.film.default.yaml`:

| Field | Drupal label | Exported label |
|---|---|---|
| `field_format` | Format | Format de la copie |
| `field_son` | Son | Son de la copie |
| `field_langue` | Langues | Langues de l’œuvre |
| `field_autres` | Autres | Autres (crédits) |
| `field_lieux` | Lieux | Lieux (vedettes-matière) |
| `field_personnes` | Personnes | Personnes (vedettes-matière) |
| `field_notes` | Notes | Notes (traitement et statut) |
| `field_url_interne` | URL du film | URL du film (Vimeo) |
| `field_edge_code` | Edge Code | Edge code (code en marge de la pellicule) |
| `field_films_relies` | Films reliés - À voir aussi | Films reliés (À voir aussi) |
| `field_credits_notes` | Crédits - commentaires | Crédits : commentaires |
| `field_descriptions_autres` | Descriptions et résumés de l’équipe du projet copiés de d’autres sources | Descriptions et résumés copiés d’autres sources par l’équipe du projet |

`body` and `promote` are hidden in the form, and `sticky` is absent from the label list; they keep Drupal's standard French wording.

A field with no entry in the map gets a label derived from its machine name, and a console warning.

**Form sections**

1. `formStructure.mjs` holds the section tree, copied from `third_party_settings.field_group` in the YAML: top-level groups by `weight`, subgroups by `weight` inside their parent, fields in `children` order.
2. `normalizeFilm` builds the labelled entries as today and adds one for `title`.
3. It derives `vimeo` and `photogramme` from those entries, as today.
4. It passes the entries to `buildSections` and returns `sections` instead of `fields`.
5. `scripts/export-films.mjs` does not change: the new warnings go through the existing `warn` callback.

**Project wiring**

- `package.json`: add `export:films` and `test:export` scripts.
- `.gitignore`: add `/exports/`.
- `README.md`: append a short usage section. The file has uncommitted local edits, so the change is append-only.
- `README.md`: add a paragraph on the `sections` shape to that usage section.

### Data Models / Contracts

**Output file**

```json
{
  "meta": {
    "generatedAt": "2025-01-01T12:00:00.000Z",
    "siteUrl": "https://cadavrexquis.ca",
    "selection": {
      "nids": [12, 48],
      "slugs": ["mon-film"],
      "file": null,
      "all": false,
      "filters": { "collection": null, "thematique": [], "year": null, "yearFrom": null, "yearTo": null, "visible": "true" }
    },
    "count": 2,
    "missing": [{ "requested": "nid:48", "reason": "filtered-out" }]
  },
  "films": [
    {
      "id": "<uuid>",
      "nid": 12,
      "title": "Mon film",
      "slug": "mon-film",
      "siteUrl": "https://cadavrexquis.ca/film/mon-film",
      "created": "2024-05-01T10:00:00+00:00",
      "changed": "2024-06-01T10:00:00+00:00",
      "vimeo": {
        "url": "https://vimeo.com/123456789/abcdef",
        "videoId": "123456789",
        "hash": "abcdef",
        "playerUrl": "https://player.vimeo.com/video/123456789?h=abcdef"
      },
      "photogramme": {
        "url": "https://<drupal-host>/sites/default/files/photogramme.jpg",
        "filename": "photogramme.jpg",
        "mime": "image/jpeg",
        "size": 123456,
        "alt": "",
        "width": 1920,
        "height": 1080
      },
      "sections": [
        {
          "id": "group_pour_le_site_public",
          "label": "0. Pour le site public",
          "description": "Pour la section «À voir aussi», renseignez le champ …",
          "fields": {
            "field_site_visible": { "label": "Visible sur le site public", "value": true },
            "field_site_collection": { "label": "Collection ou Cadavre exquis", "value": { "raw": "collection", "display": "Collection" } },
            "field_films_relies": {
              "label": "Films reliés (À voir aussi)",
              "value": [{ "nid": 48, "title": "Autre film", "slug": "autre-film", "siteUrl": "https://cadavrexquis.ca/film/autre-film" }]
            }
          }
        },
        {
          "id": "group_description_manifestation",
          "label": "2. Description de la manifestation - Description of the film elements",
          "description": "Une manifestation est un objet ou un support physique …",
          "fields": {
            "field_format": { "label": "Format de la copie", "value": "16 mm" },
            "field_resume_de_l_institution_de": {
              "label": "Résumé de l’institution détentrice",
              "value": { "html": "<p>…</p>", "text": "…" }
            },
            "field_url": { "label": "URL institutionnelle", "value": { "url": "https://…", "title": "" } }
          }
        },
        {
          "id": "group_description_de_l_oeuvre_fi",
          "label": "3. Description de l’œuvre - Film work description",
          "description": null,
          "sections": [
            {
              "id": "group_titres",
              "label": "3.1 Titres - Titles",
              "description": null,
              "fields": {
                "title": { "label": "Titre principal", "value": "Mon film" },
                "field_titre_attribue": { "label": "Titre attribué", "value": false }
              }
            },
            {
              "id": "group_credits_credits",
              "label": "3.2 Crédits - Credits",
              "description": null,
              "fields": {
                "field_realisation": { "label": "Réalisation", "value": ["Nom A", "Nom B"] }
              }
            }
          ]
        },
        {
          "id": "hors_formulaire",
          "label": "Champs hors formulaire",
          "description": null,
          "fields": {
            "body": { "label": "Corps", "value": null },
            "promote": { "label": "Promu en page d’accueil", "value": false }
          }
        }
      ]
    }
  ]
}
```

- `vimeo` is built from the first entry of `field_url_interne`; that field itself is no longer exported, because section 5 is excluded.
- The `hors_formulaire` section shown in the sample is no longer emitted, and neither is section 5.
- The sample shows only some sections and fields; the full list is in the table below.
- A section has `fields` when its definition lists fields, and `sections` when it lists subsections. `description` is always present.
- `missing[].reason` is `not-found` or `filtered-out`.

**Module signatures**

```js
// scripts/export/drupalClient.mjs
export function createClient(env)            // -> { baseUrl, getJson(urlOrPath) }
export async function fetchAllPages(client, path, params)   // -> { data: [], included: [] }
export async function fetchFilmIndex(client)                // -> IndexEntry[]
export async function fetchFilmDetail(client, uuid, include) // -> raw JSON:API document
export function relationshipNames(doc, exclude)             // -> string[]

// scripts/export/selection.mjs
export function parseCliArgs(argv)           // -> { selection, filters, options }
export async function readSelectionFile(path) // -> { nids: number[], slugs: string[] }
export function normalizeSlug(input)         // -> 'mon-film'
export function selectFilms(index, selection, filters) // -> { selected: IndexEntry[], missing: [] }

// scripts/export/normalizeFilm.mjs
export function normalizeFilm(doc, { baseUrl, siteUrl, indexById }) // -> film record
export function normalizeValue(value, ctx)   // shape-driven rules above
export function parseVimeo(url)              // -> { url, videoId, hash, playerUrl } | null
export function htmlToText(html)             // -> string

// scripts/export/fieldLabels.mjs
export const FIELD_LABELS                    // { field_realisation: 'Réalisation', ... }
export const COLLECTION_LABELS               // { collection: 'Collection', cadavre_exquis: 'Cadavre exquis' }
export function labelFor(fieldName)          // -> { label, known }

// scripts/export/formStructure.mjs
export const FORM_SECTIONS                   // [{ id, label, description, fields?: string[], sections?: [...] }]
export const UNGROUPED_SECTION               // { id: 'hors_formulaire', label: 'Champs hors formulaire', description: null, fields: ['body', 'promote'] }
export const EXCLUDED_SECTION_IDS            // Set(['group_5_traitement_et_statut', 'hors_formulaire'])
export function buildSections(entries, { warn }) // entries: Map<fieldName, { label, value }> -> section tree, without the excluded sections
```

`normalizeFilm` now returns `sections` in place of `fields`.

`parseVimeo` uses the same regular expression as `getVimeoId` in `lib/utils.ts`.

**Section definitions** (the content of `FORM_SECTIONS`, in order)

| Section `id` | `label` | Help text | Fields, in order |
|---|---|---|---|
| `group_pour_le_site_public` | 0. Pour le site public | yes | `field_site_visible`, `field_site_collection`, `field_site_photogramme`, `field_site_thematique`, `field_films_relies`, `sticky` |
| `group_identification` | 1. Identification | no | `field_numero_identification` |
| `group_description_manifestation` | 2. Description de la manifestation - Description of the film elements | yes | `field_format`, `field_son`, `field_langues`, `field_fabricant`, `field_emulsion`, `field_ratio`, `field_type_d_image`, `field_edge_code`, `field_longueur_nombre_de_bobines`, `field_longueur_metrage`, `field_longueur_pietage`, `field_duree`, `field_institution_detentrice`, `field_cote`, `field_resume_de_l_institution_de`, `field_url` |
| `group_description_de_l_oeuvre_fi` | 3. Description de l’œuvre - Film work description | no | None; it holds the next three sections. |
| `group_titres` (in section 3) | 3.1 Titres - Titles | no | `title`, `field_titre_attribue`, `field_titres_alternatifs`, `field_titre_de_serie` |
| `group_credits_credits` (in section 3) | 3.2 Crédits - Credits | no | `field_production`, `field_commanditaires`, `field_distribution`, `field_realisation`, `field_scenario`, `field_consultants`, `field_narration`, `field_direction_de_la_photograph`, `field_son_sound`, `field_musique`, `field_montage`, `field_effets_speciaux_et_animati`, `field_jeu`, `field_participation`, `field_autres`, `field_credits_notes` |
| `group_donnees_de_production_prod` (in section 3) | 3.3 Données de production - Production information | no | `field_pays_origine`, `field_annees_de_production`, `field_dates_de_production_estime`, `field_annees_de_sortie`, `field_format_de_production`, `field_langue`, `field_descriptions_cadavrexquis`, `field_descriptions_autres` |
| `group_4_vedettes_matieres` | 4. Vedettes-matières - Subject headings | no | `field_vedettes_matiere`, `field_lieux`, `field_personnes` |
| `group_5_traitement_et_statut` | 5. Traitement et statut - Treatment and status | yes | `field_traitement`, `field_statut_legal`, `field_comite_d_ethique`, `field_comite_d_ethique_notes`, `field_notes`, `field_emplacements`, `field_url_interne`, `field_liens_avec_d_autres_films` |
| `group_6_commentaires` | 6. Commentaires - Comments | no | `field_commentaires` |
| `hors_formulaire` (`UNGROUPED_SECTION`) | Champs hors formulaire | no | `body`, `promote` |

A help text is the group's `format_settings.description` in the YAML; sections without one get `description: null`.

`group_5_traitement_et_statut` and `hors_formulaire` stay in this table and in the module, but `EXCLUDED_SECTION_IDS` keeps them out of the output.

### File Structure

Files touched by the form-structure change:

```
scripts/export/
  formStructure.mjs                (new) section tree and buildSections
  normalizeFilm.mjs                (modified) returns sections instead of fields
  fieldLabels.mjs                  (modified) label for title
  __tests__/
    formStructure.test.mjs         (new)
    normalizeFilm.test.mjs         (modified) reads fields from sections
README.md                          (modified) paragraph on the sections shape
```

Files of the tool as first built:

```
scripts/
  export-films.mjs                 (new) CLI entry: args, orchestration, file writing
  export/
    drupalClient.mjs               (new)
    selection.mjs                  (new)
    normalizeFilm.mjs              (new)
    fieldLabels.mjs                (new)
    selections/
      example.txt                  (new) sample selection file
    __tests__/
      fixtures/film.jsonapi.json   (new) hand-written, no real data
      selection.test.mjs           (new)
      normalizeFilm.test.mjs       (new)
exports/                           (new, gitignored) output folder
package.json                       (modified) two scripts
.gitignore                         (modified) /exports/
README.md                          (modified) usage section
```

### Architecture Diagram

```mermaid
graph LR
  CLI[export-films.mjs] --> Sel[selection.mjs]
  CLI --> Client[drupalClient.mjs]
  Client --> API[Drupal JSON:API]
  Client --> Index[Film index]
  Index --> Sel
  Sel --> Picked[Selected UUIDs]
  Picked --> Client
  Client --> Raw[Raw film documents]
  Raw --> Norm[normalizeFilm.mjs]
  Labels[fieldLabels.mjs] --> Norm
  Form[formStructure.mjs] --> Norm
  Norm --> Out[exports/films.json]
```

The CLI asks the client for the index, hands it to the selection module, then asks the client for each selected film. The normalizer turns each raw document into a labelled record, grouped into the sections that `formStructure.mjs` defines, and the CLI writes the file.

### Risks

- **Unobserved field shapes.** Some multi-value fields were empty on the sampled node. The pass-through rule and its warning make any surprise visible on the first real run.
- **Reworded labels.** Twelve labels depart from the Drupal wording, as listed under Labels. They live in one file and are easy to correct.
- **Breaking change.** Anything that reads `film.fields.<name>` from earlier exports must be adapted to `sections`. Earlier export files are not converted.
- **Hand-copied structure.** `formStructure.mjs` can drift from the Drupal form. A field that the form gains is not exported and raises a warning; a field moved between sections does not show up at all.
- **Confidential section.** The form marks section 5 as confidential to the project team. Its fields are no longer exported, but the Vimeo link, which comes from that section, still is, in the top-level `vimeo` block.
- **Dangling references.** The help text of section 0 still points to «la section 5», which is no longer in the output.
- **Misleading help text.** The help text of section 0 is a data-entry instruction. It names «Liens avec d’autres films» as the source of «À voir aussi», while the field labelled that way is `field_films_relies`. It is exported as written.
- **Sensitive content.** Exports include internal notes and Vimeo links that may be unlisted. `/exports/` is gitignored; the README section says so.
- **Load on Drupal.** A full export sends one request per film. Concurrency defaults to 4 and is adjustable.
- **Node version.** `--env-file` and `node --test` globbing need Node 21 or later; the machine runs 22.22.1.

# Testing

### Validation Approach

- Unit tests with Node's built-in runner (`npm run test:export`) cover the pure logic: argument parsing, selection, and normalization. They use a hand-written JSON:API fixture and never touch the network.
- Live checks run the CLI against Drupal with the `.env` credentials. They are read-only.
- `npm run lint` confirms the existing app is unaffected.
- The static section tree is compared once with the YAML during implementation, using the `js-yaml` copy that eslint already installs. This check is not committed.

### Key Scenarios

| Scenario | Expected outcome |
|---|---|
| `--nid` with two existing nids | Two records, in the order requested. |
| `--slug` given as `mon-film`, `/mon-film` and a full site URL | All three resolve to the same film. |
| `--file` with a `.txt` list and with a `.json` list | Same selection as the equivalent flags. |
| `--nid` and `--slug` together | Union, with no duplicate record. |
| `--all --collection cadavre_exquis` | Only films with that `field_site_collection`. |
| `--all --thematique` with different case and accents | Matches the term. |
| `--all --year-from 1950 --year-to 1969` | Only films whose parsed year is in range. |
| `--dry-run` | Lists nid, slug and title; writes no file. |
| Normalizing the fixture | Term names resolved; `{ html, text }` for rich text; absolute still-image URL; `vimeo` block with `videoId`, `hash` and `playerUrl`; every field has a label. |
| Live export of one film | The file parses as JSON; `vimeo.url` and `photogramme.url` are absolute; the still-image URL answers a HEAD request with 200. |
| Building sections from a full set of entries | Section labels come in form order, from `0. Pour le site public` to `6. Commentaires - Comments`, without `5. Traitement et statut` and without `Champs hors formulaire`. |
| Section 3 | It has no `fields`; its `sections` are 3.1, 3.2 and 3.3, in that order. |
| Fields inside a section | Same order as in the Section definitions table; each field appears exactly once in the tree. |
| Help texts | Sections 0 and 2 carry their text in the output; every other exported section has `description: null`. |
| `title` | Present in `group_titres` with the label `Titre principal`, and still at the top of the record. |
| Live export of one film after the change | 63 fields across all sections (the 62 from before plus `title`); no `fields` key; `vimeo` and `photogramme` unchanged. |
| Live export of one film after the exclusion | 55 fields (63 minus the 6 returned fields of section 5, `body` and `promote`); no section 5 and no `hors_formulaire`; `vimeo` and `photogramme` unchanged. |

### Edge Cases

- No selector and no filter: help text, non-zero exit, no request sent.
- Unknown nid or slug: listed in the console and in `meta.missing` as `not-found`.
- Explicit nid of a non-visible film with the default `--visible true`: reported as `filtered-out`; exported with `--visible all`.
- Film with no `field_url_interne` or no `field_site_photogramme`: `vimeo` or `photogramme` is `null`.
- Vimeo URL without a hash: `hash` is `null` and `playerUrl` has no `?h=`.
- Field with no entry in `FIELD_LABELS`: exported with a derived label and a warning.
- Value of an unrecognised shape: exported unchanged with a warning.
- Missing env variable: clear error naming the variable, without printing any value.
- A detail request that keeps failing: non-zero exit and no output file.
- Field listed in an exported section but not returned by Drupal: left out of the record; named once in the console.
- Field of an excluded section, returned by Drupal or not (`field_notes`, `field_comite_d_ethique`, `body`): left out of the record, without a warning.
- Field returned by Drupal but listed in no section: left out of the record, with a warning.
- Section whose fields are all empty: still emitted, with its fields holding `null` or `[]`.
- A key of `FIELD_LABELS` with no place in `FORM_SECTIONS` or `UNGROUPED_SECTION`: a unit test fails.

### Test Changes

- Add `scripts/export/__tests__/selection.test.mjs` and `scripts/export/__tests__/normalizeFilm.test.mjs`.
- Add the fixture `scripts/export/__tests__/fixtures/film.jsonapi.json`.
- The project had no tests before this tool.
- For the form structure, add `scripts/export/__tests__/formStructure.test.mjs`.
- Update `scripts/export/__tests__/normalizeFilm.test.mjs` so that its `film.fields.<name>` assertions read from `film.sections`.

# Delivery Steps

### ✓ Step 1: Build the Drupal client, film index and selection with a dry-run CLI
`npm run export:films -- <selection> --dry-run` lists exactly the films that match the given nids, slugs, selection file and filters.

- Create `scripts/export/drupalClient.mjs`:
  - `createClient` reads `NEXT_PUBLIC_DRUPAL_BASE_URL`, `NEXT_PUBLIC_DRUPAL_USERNAME` and `NEXT_PUBLIC_DRUPAL_PASSWORD`, and fails with a clear message naming any missing variable.
  - `getJson` sends GET requests with a Basic auth header and the JSON:API `Accept` header.
  - `fetchAllPages` follows `links.next` until there is none and merges `data` and `included`.
  - `fetchFilmIndex` requests the sparse index fields with `include=field_site_thematique` and returns `{ id, nid, title, slug, collection, year, visible, thematiques }` entries.
- Create `scripts/export/selection.mjs`:
  - `parseCliArgs` uses `node:util` `parseArgs` for `--nid`, `--slug`, `--file`, `--all`, `--collection`, `--thematique`, `--year`, `--year-from`, `--year-to`, `--visible`, `--out`, `--dry-run`, `--concurrency`, `--compact`, `--help`.
  - `normalizeSlug` accepts a bare slug, a leading-slash alias or a full `/film/<slug>` URL.
  - `readSelectionFile` reads `.txt` (one entry per line, `#` comments) and `.json` (`{ nids, slugs }`).
  - `selectFilms` unions the explicit selectors, applies filters with AND, defaults `--visible` to `true`, and returns `missing` entries with reason `not-found` or `filtered-out`.
- Create `scripts/export-films.mjs` as the entry point: print help when there is no selector and no filter, build the index, run the selection, and print nid, slug and title for `--dry-run`.
- Add `../../scripts/export/selections/selection-example.txt`.
- Add the `export:films` (`node --env-file=.env scripts/export-films.mjs`) and `test:export` scripts to `package.json`.
- Add `scripts/export/__tests__/selection.test.mjs` covering argument parsing, slug normalization, both file formats, union and de-duplication, each filter, and `missing` reporting.
- Validate with `npm run test:export` and one live `--dry-run` using a filter.

### ✓ Step 2: Fetch full film data and normalize it into labelled records
Each selected film is downloaded with all its relationships and turned into a record with labelled fields, a `vimeo` block and a `photogramme` block.

- Extend `scripts/export/drupalClient.mjs`:
  - `relationshipNames` collects relationship names from a film document, excluding `node_type` and `field_films_relies`.
  - `fetchFilmDetail` requests `/jsonapi/node/film/<uuid>` with the discovered `include` list, retrying up to 3 times.
- Create `scripts/export/fieldLabels.mjs`:
  - `FIELD_LABELS` with the labels copied from `components/filmPage.jsx` and the nineteen proposed labels from the Technical Design.
  - `COLLECTION_LABELS` for `collection` and `cadavre_exquis`.
  - `labelFor` returns a derived label and `known: false` for unmapped fields.
- Create `scripts/export/normalizeFilm.mjs`:
  - `normalizeValue` applies the shape-driven rules: term names, `{ html, text }`, `{ url, title }`, double fields, file objects, film references, and pass-through with a warning.
  - `parseVimeo` reuses the `getVimeoId` regular expression and returns `{ url, videoId, hash, playerUrl }`.
  - `htmlToText` strips tags and decodes entities.
  - `normalizeFilm` builds the record: identity fields, `siteUrl`, `created`, `changed`, `vimeo`, `photogramme` with an absolute URL, and ordered `fields`.
  - `field_films_relies` is resolved from the film index.
- Add the hand-written fixture `scripts/export/__tests__/fixtures/film.jsonapi.json` and `scripts/export/__tests__/normalizeFilm.test.mjs`, covering every rule, a Vimeo URL with and without a hash, a film with no Vimeo link or still image, an unmapped field and an unrecognised value shape.
- Validate with `npm run test:export`.

### ✓ Step 3: Write the JSON data set, report problems and document the tool
`npm run export:films` writes a complete, validated JSON file into a gitignored folder, reports anything missing or failed, and is documented in the README.

- Complete `scripts/export-films.mjs`:
  - Download selected films with the `--concurrency` limit and show progress in the console.
  - Assemble `{ meta, films }` with `generatedAt`, `siteUrl`, the selection and filters used, `count` and `missing`.
  - Write to `--out`, or to `exports/films-<YYYYMMDD-HHmmss>.json`, creating the folder if needed; honour `--compact`.
  - Print a summary: films exported, missing entries with reasons, and warnings for unmapped fields or unrecognised shapes.
  - Exit with a non-zero code and write no file if any film fails after its retries.
- Add `/exports/` to `.gitignore`.
- Append a usage section to `README.md` with the command, the selection and filter flags, the selection file formats, the output location, and a note that exports contain internal notes and Vimeo links. Leave the existing uncommitted edits in that file untouched.
- Validate live:
  - Export one film by nid and check that the file parses, every field has a label, and `vimeo.url` and `photogramme.url` are absolute.
  - Confirm the still-image URL answers a HEAD request with 200.
  - Request one unknown nid and confirm it appears in `meta.missing`.
  - Review any warnings about unrecognised value shapes and adjust `normalizeValue` if a real field needs a rule.
- Run `npm run lint` to confirm the app is unaffected.

### ✓ Step 4: Add the static form structure and the section builder
`buildSections` turns a map of labelled field entries into the section tree of the Drupal form, and is covered by unit tests.

- Create `scripts/export/formStructure.mjs`:
  - `FORM_SECTIONS` holds the ten form sections from the Section definitions table, in form order, with the three subsections nested in `group_description_de_l_oeuvre_fi`.
  - Section labels are copied exactly from the `label` values in `.junie/entity_form_display-node.film.default.yaml`.
  - The three help texts are copied from `format_settings.description` of `group_pour_le_site_public`, `group_description_manifestation` and `group_5_traitement_et_statut`. Only `\r\n` becomes `\n`, and trailing whitespace is removed.
  - Every other section gets `description: null`.
  - `UNGROUPED_SECTION` is `{ id: 'hors_formulaire', label: 'Champs hors formulaire', description: null, fields: ['body', 'promote'] }`.
  - `buildSections(entries, { warn })` walks the tree and returns `{ id, label, description, fields?, sections? }` objects, with fields in the listed order.
  - A listed field missing from `entries` is left out, with a warning that names the field and no film, so that the CLI's warning `Set` prints it once.
  - An entry listed nowhere is added to the last section after `body` and `promote`, alphabetically, with a warning.
- Add `title: 'Titre principal'` to `FIELD_LABELS` in `scripts/export/fieldLabels.mjs`.
- Add `scripts/export/__tests__/formStructure.test.mjs` covering:
  - section order and the nesting of section 3;
  - every listed field appearing exactly once;
  - every `FIELD_LABELS` key having a place in `FORM_SECTIONS` or `UNGROUPED_SECTION`;
  - the three descriptions, and `null` elsewhere;
  - a listed field that is missing, and an entry that is listed nowhere.
- Compare `FORM_SECTIONS` once with the YAML, using the `js-yaml` copy in `node_modules`. Do not commit this check or declare the dependency.
- Validate with `npm run test:export`.

### ✓ Step 5: Export nested sections from normalizeFilm and document the new shape
Every exported film has a `sections` tree in place of the flat `fields` object, and the README describes it.

- Update `normalizeFilm` in `scripts/export/normalizeFilm.mjs`:
  - Build the labelled entries for all fields as today, and add a `title` entry from `attributes.title`.
  - Keep deriving `vimeo` and `photogramme` from the `field_url_interne` and `field_site_photogramme` entries.
  - Call `buildSections` with the entries and the existing `warn` callback.
  - Return `sections` and drop `fields`; keep every other top-level key.
- Leave `scripts/export-films.mjs` unchanged.
- Update `scripts/export/__tests__/normalizeFilm.test.mjs`:
  - Add a helper that finds a field by name in `film.sections`, and use it in place of `film.fields.<name>`.
  - Assert that `title` is in `group_titres`.
  - Assert that `field_unknown_shape` lands in `hors_formulaire` with a warning.
  - Assert that `film.fields` is undefined.
- Add a paragraph to the export section of `README.md` that describes `sections`, the `Champs hors formulaire` section, and the fact that Drupal marks section 5 as confidential.
- Validate:
  - Run `npm run test:export`.
  - Export one film live. Check that the section labels come in form order, that the sections hold 63 fields in total (the 62 from before plus `title`), and that `vimeo` and `photogramme` are unchanged.
  - Confirm that the console names `field_comite_d_ethique` and `field_comite_d_ethique_notes` once each as not returned.
  - Run `npm run lint`.

### ✓ Step 6: Remove section 5 and the out-of-form section from the output
Exported films no longer contain `group_5_traitement_et_statut` or `hors_formulaire`; the top-level `vimeo` block is unchanged.

- Update `scripts/export/formStructure.mjs`:
  - Add `EXCLUDED_SECTION_IDS` with `group_5_traitement_et_statut` and `hors_formulaire`; keep both definitions in the module.
  - `buildSections` skips excluded sections at every level, and does not warn about their missing fields.
  - An entry listed in no section is not exported, and raises a warning.
- Leave `normalizeFilm.mjs` unchanged: `vimeo` is still derived from the `field_url_interne` entry.
- Update `formStructure.test.mjs` and `normalizeFilm.test.mjs` for the new output.
- Update the `sections` paragraph of `README.md`.
- Validate with `npm run test:export` and one live export of one film (55 fields, 9 sections including the 3 subsections).
# Cadavre Exquis
## Projet créatif du Département d’histoire de l’art, de cinéma et des médias audiovisuels de l'Univesité de Montréal
### [cadavrexquis.ca](https://cadavrexquis.ca/)

Porteur de projet : André Habib  
Design graphique : Dominique Fortier  
Développement web : Myriam Bizier
Collaboration: Louis Pelletier, Corina MacDonald

## Deploying to Netlify

This site requires [Netlify Next Runtime v5](https://docs.netlify.com/frameworks/next-js/overview/) for full functionality. That version is now being gradually rolled out to all Netlify accounts. 

After deploying via the button below, please visit the **Site Overview** page for your new site to check whether it is already using the v5 runtime. If not, you'll be prompted to opt-in to to v5.

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/netlify-templates/next-platform-starter)

## Developing Locally

1. Clone this repository, then run `npm install` in its root directory.

2. For the starter to have full functionality locally (e.g. edge functions, blob store), please ensure you have an up-to-date version of Netlify CLI. Run:

```
npm install netlify-cli@latest -g
```

3. Link your local repository to the deployed Netlify site. This will ensure you're using the same runtime version for both local development and your deployed site.

```bash
netlify link
```

4. Then, run the Next.js development server via Netlify CLI:

- to start the development server:
```bash
netlify dev
```

- to clear Next cache :
```bash
rm -rf .next
```

If your browser doesn't navigate to the site automatically, visit [localhost:8888](http://localhost:8888).

5. Linting, to detect potential bugs before deployment
```
npm run lint
```

## Deploy
GIT push to main on Github repo. It triggers a Netlify deployment.


## Actions sur DB Drupal depuis migration drupal version majeure 
- Adaptation du node type Article pour les documents (renommé Document)
- Ajout de deux nodes Documents tests

## Note sur un bogue d'hydratation et le composant TempProtectLayout
- Le composant de protection temporaire par mot de passe est laissé volontairement même en prod
- On y a retiré les fonctionnalités de prompt pour verification de mot de passe
- Il inclue un useEffect qui prévient un bogue d'hydratation React.
- Le bogue demanderait un refactor de tous les appels à localStorage, date(now) et typeof window !== 'undefined')
- Semble-t-il que l'appel d'un premier useEffect avant tout rendu html, comme le fait TempProtectLayout dans sa plus simple expression, prévient le bogue d'hydratation React.

Ref : https://nextjs.org/docs/messages/react-hydration-error

## Exporting film JSON for AI training

The local Node CLI exports selected Drupal `node--film` records to JSON. It is not part of the website or Netlify deployment and requires the Drupal URL, username, and password in the existing `.env` file.

```bash
npm run export:films -- --nid 12,48
npm run export:films -- --collection cadavre_exquis --thematique "Cinéma québécois" --dry-run
npm run export:films -- --file scripts/export/selections/selection-example.txt
```

Use `--nid` and `--slug` to select exact films, `--file` to load a reusable list, or `--all` to start with every film. Available filters are `--collection`, repeatable `--thematique`, `--year`, `--year-from`/`--year-to`, and `--visible true|false|all` (defaults to `true`). Selectors can be combined; filters apply together. `--dry-run` previews the selection without writing an export.

Selection files may be `.txt` files with one nid or slug per line (`#` starts a comment), or `.json` files shaped like `{ "nids": [12], "slugs": ["mon-film"] }`. The example text file contains commented sample entries; replace them with the films you want.

Exports are written to `exports/films-<timestamp>.json` by default; use `--out <path>` to choose another location. `/exports/` is gitignored. Exported records may contain internal notes and unlisted Vimeo links, so handle the files as sensitive data and do not commit or share them unintentionally.

Once in a while, update the form structure from Drupal to ensure it remains consistent with the data. Go to the DRupal path `/admin/config/development/configuration/single/export/entity_form_display/node.film.default` to copy and paste the form structure in the file .junie/entity_form_display-node.film.default.yaml

Each film’s `sections` array follows the Drupal data-entry form, including its nested subsections, French labels, field order, and help text. Two sections are left out of the export: section 5 (`group_5_traitement_et_statut`), which Drupal marks as confidential, and `Champs hors formulaire` (`hors_formulaire`), which holds the fields hidden from or absent in the form. The Vimeo link, which comes from section 5, is still exported in each film’s top-level `vimeo` block. To export a section again, remove its id from `EXCLUDED_SECTION_IDS` in `scripts/export/formStructure.mjs`.

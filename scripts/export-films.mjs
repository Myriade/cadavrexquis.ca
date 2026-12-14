import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createClient, fetchFilmDetail, fetchFilmIndex, relationshipNames } from './export/drupalClient.mjs'
import { parseCliArgs, readSelectionFile, selectFilms } from './export/selection.mjs'
import { normalizeFilm } from './export/normalizeFilm.mjs'

const SITE_URL = 'https://cadavrexquis.ca'

const HELP_TEXT = `Usage: npm run export:films -- [selection] [filters] [options]

Selection:
  --nid 12,48,103          Select one or more Drupal node IDs (repeatable)
  --slug mon-film,autre     Select one or more film slugs or /film/<slug> paths
  --file <path>             Read nids/slugs from a .txt or .json selection file
  --all                     Select every film

Filters (combined with AND; without an explicit selector, filter all films):
  --collection <value>      collection or cadavre_exquis
  --thematique <name>       Match a theme name (repeatable, accent-insensitive)
  --year <year>             Exact release year
  --year-from <year>        Inclusive lower year bound
  --year-to <year>          Inclusive upper year bound
  --visible <value>         true (default), false, or all

Options:
  --dry-run                 List selected films without downloading details
  --out <path>              Output JSON file (default: exports/films-<timestamp>.json)
  --concurrency <n>         Parallel detail requests (default: 4)
  --compact                 Write minified JSON
  --help                    Show this help

Text selection files accept one nid or slug per line; # begins a comment.
JSON selection files use { "nids": [], "slugs": [] }.`

const FILTER_FLAGS = new Set(['--collection', '--thematique', '--year', '--year-from', '--year-to', '--visible'])

function hasFilterArgument(argv) {
	return argv.some((argument) => FILTER_FLAGS.has(argument.split('=', 1)[0]))
}

function hasSelector(selection) {
	return selection.all || selection.nids.length > 0 || selection.slugs.length > 0 || Boolean(selection.file)
}

function printMissing(missing) {
	for (const item of missing) {
		console.log(`Missing ${item.requested}: ${item.reason}`)
	}
}

function timestampForFilename(date) {
	return date.toISOString().replace(/[-:]/g, '').replace(/T/, '-').slice(0, 15)
}

async function downloadFilms(selected, client, options, indexById, warnings) {
	if (!selected.length) return { films: [], failures: [] }

	console.log(`Discovering film relationships from nid ${selected[0].nid}...`)
	const firstDocument = await fetchFilmDetail(client, selected[0].id)
	const include = relationshipNames(firstDocument)
	const films = new Array(selected.length)
	const failures = []
	let nextIndex = 0
	let completed = 0

	async function worker() {
		while (nextIndex < selected.length) {
			const index = nextIndex
			nextIndex += 1
			const entry = selected[index]
			try {
				const document = await fetchFilmDetail(client, entry.id, include)
				films[index] = normalizeFilm(document, {
					baseUrl: client.baseUrl,
					siteUrl: SITE_URL,
					indexById,
					warn: (message) => warnings.add(message),
				})
			} catch (error) {
				failures.push({ film: entry, message: error.message })
			}
			completed += 1
			console.log(`Processed ${completed}/${selected.length} films`)
		}
	}

	const workerCount = Math.min(options.concurrency, selected.length)
	await Promise.all(Array.from({ length: workerCount }, () => worker()))
	return { films, failures }
}

function defaultOutputPath(date) {
	return path.join('exports', `films-${timestampForFilename(date)}.json`)
}

function reportWarnings(warnings) {
	for (const warning of warnings) {
		console.warn(`Warning: ${warning}`)
	}
}

async function main(argv) {
	const { selection, filters, options } = parseCliArgs(argv)
	if (options.help) {
		console.log(HELP_TEXT)
		return
	}
	if (!hasSelector(selection) && !hasFilterArgument(argv)) {
		console.log(HELP_TEXT)
		process.exitCode = 1
		return
	}

	if (selection.file) {
		const fileSelection = await readSelectionFile(selection.file)
		selection.nids.push(...fileSelection.nids)
		selection.slugs.push(...fileSelection.slugs)
	}

	const client = createClient(process.env)
	const index = await fetchFilmIndex(client)
	const { selected, missing } = selectFilms(index, selection, filters)
	if (options.dryRun) {
		console.log(`Selected ${selected.length} film(s):`)
		for (const film of selected) {
			console.log(`${film.nid}\t${film.slug || ''}\t${film.title || ''}`)
		}
		printMissing(missing)
		return
	}

	const warnings = new Set()
	const indexById = new Map(index.map((film) => [film.id, film]))
	const { films, failures } = await downloadFilms(selected, client, options, indexById, warnings)
	if (failures.length) {
		for (const failure of failures) {
			console.error(`Failed film nid ${failure.film.nid}: ${failure.message}`)
		}
		throw new Error(`${failures.length} film(s) failed; no output file was written`)
	}

	const generatedAt = new Date()
	const output = options.out || defaultOutputPath(generatedAt)
	const exportData = {
		meta: {
			generatedAt: generatedAt.toISOString(),
			siteUrl: SITE_URL,
			selection: {
				nids: selection.nids,
				slugs: selection.slugs,
				file: selection.file,
				all: selection.all,
				filters,
			},
			count: films.length,
			missing,
		},
		films,
	}

	await mkdir(path.dirname(output), { recursive: true })
	await writeFile(output, JSON.stringify(exportData, null, options.compact ? 0 : 2), 'utf8')
	console.log(`Exported ${films.length} film(s) to ${output}`)
	printMissing(missing)
	reportWarnings(warnings)
}

main(process.argv.slice(2)).catch((error) => {
	console.error(error.message)
	process.exitCode = 1
})
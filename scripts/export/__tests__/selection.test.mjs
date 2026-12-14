import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { normalizeSlug, parseCliArgs, readSelectionFile, selectFilms } from '../selection.mjs'

const index = [
	{ id: 'film-a', nid: 12, title: 'Film A', slug: 'mon-film', collection: 'collection', year: 1965, visible: true, thematiques: ['Cinéma québécois'] },
	{ id: 'film-b', nid: 48, title: 'Film B', slug: 'autre-film', collection: 'cadavre_exquis', year: 1972, visible: false, thematiques: ['Mémoire'] },
	{ id: 'film-c', nid: 103, title: 'Film C', slug: 'troisieme-film', collection: 'collection', year: 1958, visible: true, thematiques: ['mémoire'] },
]

function defaultFilters(overrides = {}) {
	return { collection: null, thematique: [], year: null, yearFrom: null, yearTo: null, visible: 'true', ...overrides }
}

test('parseCliArgs handles selectors, filters, and options', () => {
	const parsed = parseCliArgs([
		'--nid', '12,48', '--nid', '103', '--slug', 'mon-film,/film/autre-film', '--file', 'selection.txt', '--all',
		'--collection', 'collection', '--thematique', 'Mémoire', '--year', '1965', '--year-from', '1950', '--year-to', '1969',
		'--visible', 'all', '--out', 'films.json', '--dry-run', '--concurrency', '3', '--compact', '--help',
	])

	assert.deepEqual(parsed.selection, {
		nids: [12, 48, 103],
		slugs: ['mon-film', 'autre-film'],
		file: 'selection.txt',
		all: true,
	})
	assert.deepEqual(parsed.filters, {
		collection: 'collection',
		thematique: ['Mémoire'],
		year: 1965,
		yearFrom: 1950,
		yearTo: 1969,
		visible: 'all',
	})
	assert.deepEqual(parsed.options, { out: 'films.json', dryRun: true, concurrency: 3, compact: true, help: true })
})

test('parseCliArgs validates values and defaults visibility to true', () => {
	assert.equal(parseCliArgs([]).filters.visible, 'true')
	assert.throws(() => parseCliArgs(['--nid', '0']), /--nid/)
	assert.throws(() => parseCliArgs(['--visible', 'sometimes']), /--visible/)
	assert.throws(() => parseCliArgs(['--year-from', '1970', '--year-to', '1960']), /year-from/)
	assert.throws(() => parseCliArgs(['--concurrency', '0']), /concurrency/)
})

test('normalizeSlug accepts a slug, alias, film path, and full URL', () => {
	assert.equal(normalizeSlug('mon-film'), 'mon-film')
	assert.equal(normalizeSlug('/mon-film'), 'mon-film')
	assert.equal(normalizeSlug('/film/mon-film/'), 'mon-film')
	assert.equal(normalizeSlug('https://cadavrexquis.ca/film/mon-film?preview=1'), 'mon-film')
	assert.equal(normalizeSlug('/film/film-%C3%A9t%C3%A9'), 'film-été')
})

test('readSelectionFile parses text lists and JSON selector lists', async (t) => {
	const directory = await mkdtemp(path.join(os.tmpdir(), 'film-export-selection-'))
	t.after(async () => rm(directory, { recursive: true, force: true }))
	const textPath = path.join(directory, 'selection.txt')
	const jsonPath = path.join(directory, 'selection.json')
	await writeFile(textPath, '# saved selection\n12\n/film/mon-film\n\n48 # hidden film\n')
	await writeFile(jsonPath, JSON.stringify({ nids: [12, 103], slugs: ['https://cadavrexquis.ca/film/autre-film'] }))

	assert.deepEqual(await readSelectionFile(textPath), { nids: [12, 48], slugs: ['mon-film'] })
	assert.deepEqual(await readSelectionFile(jsonPath), { nids: [12, 103], slugs: ['autre-film'] })
	assert.equal(await readFile(textPath, 'utf8').then((content) => content.startsWith('#')), true)
})

test('selectFilms unions selectors in request order and de-duplicates matching films', () => {
	const result = selectFilms(index, { nids: [48, 12], slugs: ['mon-film'], all: false }, defaultFilters({ visible: 'all' }))
	assert.deepEqual(result.selected.map((film) => film.nid), [48, 12])
	assert.deepEqual(result.missing, [])
})

test('selectFilms applies collection, accent-insensitive theme, exact year, range, and visibility filters', () => {
	assert.deepEqual(selectFilms(index, { nids: [], slugs: [], all: true }, defaultFilters({ collection: 'cadavre_exquis', visible: 'all' })).selected.map((film) => film.nid), [48])
	assert.deepEqual(selectFilms(index, { nids: [], slugs: [], all: true }, defaultFilters({ thematique: ['MEMOIRE'], visible: 'all' })).selected.map((film) => film.nid), [48, 103])
	assert.deepEqual(selectFilms(index, { nids: [], slugs: [], all: true }, defaultFilters({ year: 1965 })).selected.map((film) => film.nid), [12])
	assert.deepEqual(selectFilms(index, { nids: [], slugs: [], all: true }, defaultFilters({ yearFrom: 1950, yearTo: 1969 })).selected.map((film) => film.nid), [12, 103])
	assert.deepEqual(selectFilms(index, { nids: [], slugs: [], all: true }, defaultFilters({ visible: 'false' })).selected.map((film) => film.nid), [48])
})

test('selectFilms reports unknown and filtered explicit requests', () => {
	const result = selectFilms(index, { nids: [999, 48], slugs: ['missing-film'], all: false }, defaultFilters())
	assert.deepEqual(result.selected, [])
	assert.deepEqual(result.missing, [
		{ requested: 'nid:999', reason: 'not-found' },
		{ requested: 'slug:missing-film', reason: 'not-found' },
		{ requested: 'nid:48', reason: 'filtered-out' },
	])
})

test('selectFilms uses filters as the selector when no explicit film is supplied', () => {
	const result = selectFilms(index, { nids: [], slugs: [], all: false }, defaultFilters({ yearFrom: 1960, yearTo: 1970 }))
	assert.deepEqual(result.selected.map((film) => film.nid), [12])
	assert.deepEqual(result.missing, [])
})

test('an empty selection file does not fall back to selecting all films', () => {
	const result = selectFilms(index, { nids: [], slugs: [], file: 'empty.txt', all: false }, defaultFilters())
	assert.deepEqual(result.selected, [])
})
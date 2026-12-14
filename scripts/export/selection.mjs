import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

const ARG_OPTIONS = {
	nid: { type: 'string', multiple: true },
	slug: { type: 'string', multiple: true },
	file: { type: 'string' },
	all: { type: 'boolean' },
	collection: { type: 'string' },
	thematique: { type: 'string', multiple: true },
	year: { type: 'string' },
	'year-from': { type: 'string' },
	'year-to': { type: 'string' },
	visible: { type: 'string' },
	out: { type: 'string' },
	'dry-run': { type: 'boolean' },
	concurrency: { type: 'string' },
	compact: { type: 'boolean' },
	help: { type: 'boolean' },
}

function splitList(values) {
	return (values || []).flatMap((value) => String(value).split(',')).map((value) => value.trim()).filter(Boolean)
}

function parseInteger(value, name, { minimum = 0 } = {}) {
	if (!/^\d+$/.test(String(value))) {
		throw new Error(`--${name} must be an integer`)
	}
	const parsed = Number(value)
	if (!Number.isSafeInteger(parsed) || parsed < minimum) {
		throw new Error(`--${name} must be an integer greater than or equal to ${minimum}`)
	}
	return parsed
}

function parseNids(values) {
	return splitList(values).map((value) => parseInteger(value, 'nid', { minimum: 1 }))
}

export function normalizeSlug(input) {
	if (typeof input !== 'string' || !input.trim()) {
		throw new Error('Slug must not be empty')
	}

	let pathname = input.trim()
	if (/^[a-z][a-z\d+.-]*:\/\//i.test(pathname)) {
		try {
			pathname = new URL(pathname).pathname
		} catch {
			throw new Error(`Invalid slug URL: ${input}`)
		}
	}

	pathname = pathname.replace(/^\/+|\/+$/g, '')
	const segments = pathname.split('/').filter(Boolean)
	if (segments[0]?.toLowerCase() === 'film') segments.shift()
	if (segments.length !== 1) {
		throw new Error(`Expected a film slug or /film/<slug> path: ${input}`)
	}

	try {
		return decodeURIComponent(segments[0])
	} catch {
		throw new Error(`Invalid URL encoding in slug: ${input}`)
	}
}

export function parseCliArgs(argv) {
	const { values } = parseArgs({ options: ARG_OPTIONS, args: argv, strict: true, allowPositionals: false })
	const selection = {
		nids: parseNids(values.nid),
		slugs: splitList(values.slug).map(normalizeSlug),
		file: values.file || null,
		all: Boolean(values.all),
	}
	const filters = {
		collection: values.collection || null,
		thematique: (values.thematique || []).map((value) => value.trim()).filter(Boolean),
		year: values.year === undefined ? null : parseInteger(values.year, 'year', { minimum: 1 }),
		yearFrom: values['year-from'] === undefined ? null : parseInteger(values['year-from'], 'year-from', { minimum: 1 }),
		yearTo: values['year-to'] === undefined ? null : parseInteger(values['year-to'], 'year-to', { minimum: 1 }),
		visible: values.visible || 'true',
	}
	const options = {
		out: values.out || null,
		dryRun: Boolean(values['dry-run']),
		concurrency: values.concurrency === undefined
			? 4
			: parseInteger(values.concurrency, 'concurrency', { minimum: 1 }),
		compact: Boolean(values.compact),
		help: Boolean(values.help),
	}

	if (filters.collection && !['collection', 'cadavre_exquis'].includes(filters.collection)) {
		throw new Error('--collection must be collection or cadavre_exquis')
	}
	if (!['true', 'false', 'all'].includes(filters.visible)) {
		throw new Error('--visible must be true, false or all')
	}
	if (filters.yearFrom !== null && filters.yearTo !== null && filters.yearFrom > filters.yearTo) {
		throw new Error('--year-from must not be greater than --year-to')
	}

	return { selection, filters, options }
}

export async function readSelectionFile(path) {
	const content = await readFile(path, 'utf8')
	const extension = path.split('.').pop()?.toLowerCase()
	if (extension === 'json') {
		let parsed
		try {
			parsed = JSON.parse(content)
		} catch {
			throw new Error(`Selection file is not valid JSON: ${path}`)
		}
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('JSON selection file must be an object with nids and/or slugs arrays')
		}
		if (parsed.nids !== undefined && !Array.isArray(parsed.nids)) {
			throw new Error('The nids property in a JSON selection file must be an array')
		}
		if (parsed.slugs !== undefined && !Array.isArray(parsed.slugs)) {
			throw new Error('The slugs property in a JSON selection file must be an array')
		}
		return {
			nids: (parsed.nids || []).map((nid) => parseInteger(nid, 'nid', { minimum: 1 })),
			slugs: (parsed.slugs || []).map(normalizeSlug),
		}
	}
	if (extension !== 'txt') {
		throw new Error('Selection file must use the .txt or .json extension')
	}

	const nids = []
	const slugs = []
	for (const line of content.split(/\r?\n/)) {
		const value = line.split('#', 1)[0].trim()
		if (!value) continue
		if (/^\d+$/.test(value)) {
			nids.push(parseInteger(value, 'nid', { minimum: 1 }))
		} else {
			slugs.push(normalizeSlug(value))
		}
	}
	return { nids, slugs }
}

function normalizeText(value) {
	return String(value)
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLocaleLowerCase()
		.trim()
}

function matchesFilters(film, filters) {
	if (filters.collection && film.collection !== filters.collection) return false
	if (filters.thematique.length) {
		const requestedThemes = filters.thematique.map(normalizeText)
		if (!film.thematiques.some((theme) => requestedThemes.includes(normalizeText(theme)))) return false
	}
	if (filters.year !== null && film.year !== filters.year) return false
	if (filters.yearFrom !== null && (film.year === null || film.year < filters.yearFrom)) return false
	if (filters.yearTo !== null && (film.year === null || film.year > filters.yearTo)) return false
	if (filters.visible !== 'all' && film.visible !== (filters.visible === 'true')) return false
	return true
}

export function selectFilms(index, selection, filters) {
	const byNid = new Map(index.map((film) => [Number(film.nid), film]))
	const bySlug = new Map(index.filter((film) => film.slug).map((film) => [normalizeSlug(film.slug), film]))
	const requested = []
	const missing = []
	const seenRequests = new Set()
	const explicitlySelected = Boolean(selection.file) || selection.nids.length > 0 || selection.slugs.length > 0

	function addRequest(requestedLabel, film) {
		if (seenRequests.has(requestedLabel)) return
		seenRequests.add(requestedLabel)
		if (!film) {
			missing.push({ requested: requestedLabel, reason: 'not-found' })
			return
		}
		requested.push({ requested: requestedLabel, film })
	}

	for (const nid of selection.nids) {
		addRequest(`nid:${nid}`, byNid.get(Number(nid)))
	}
	for (const slug of selection.slugs) {
		const normalizedSlug = normalizeSlug(slug)
		addRequest(`slug:${normalizedSlug}`, bySlug.get(normalizedSlug))
	}

	let candidates
	if (selection.all || !explicitlySelected) {
		candidates = index
	} else {
		const byId = new Map()
		for (const { film } of requested) byId.set(film.id, film)
		candidates = [...byId.values()]
	}

	const selected = candidates.filter((film) => matchesFilters(film, filters))
	const selectedIds = new Set(selected.map((film) => film.id))
	for (const { requested: label, film } of requested) {
		if (!selectedIds.has(film.id)) {
			missing.push({ requested: label, reason: 'filtered-out' })
		}
	}

	return { selected, missing }
}
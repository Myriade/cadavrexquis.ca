import { COLLECTION_LABELS, FIELD_LABELS, labelFor } from './fieldLabels.mjs'
import { buildSections } from './formStructure.mjs'

const SYSTEM_ATTRIBUTES = new Set([
	'drupal_internal__nid',
	'title',
	'path',
	'created',
	'changed',
])

const HTML_ENTITIES = {
	amp: '&',
	apos: "'",
	aacute: 'á',
	aelig: 'æ',
	agrave: 'à',
	acirc: 'â',
	auml: 'ä',
	ccedil: 'ç',
	eacute: 'é',
	egrave: 'è',
	ecirc: 'ê',
	euml: 'ë',
	euro: '€',
	gt: '>',
	laquo: '«',
	ldquo: '“',
	lsquo: '‘',
	lt: '<',
	mdash: '—',
	ndash: '–',
	nbsp: ' ',
	oacute: 'ó',
	ocirc: 'ô',
	oelig: 'œ',
	ograve: 'ò',
	quot: '"',
	rdquo: '”',
	rsquo: '’',
	ugrave: 'ù',
	ucirc: 'û',
	uuml: 'ü',
	copy: '©',
	reg: '®',
	trade: '™',
	hellip: '…',
}

function warn(ctx, message) {
	(ctx?.warn || console.warn)(message)
}

function absoluteUrl(url, baseUrl) {
	if (!url) return null
	try {
		return new URL(url, `${baseUrl.replace(/\/$/, '')}/`).toString()
	} catch {
		return url
	}
}

function includedResource(reference, ctx) {
	return ctx.includedById?.get(`${reference.type}:${reference.id}`) || null
}

function fileValue(reference, ctx) {
	const resource = includedResource(reference, ctx)
	if (!resource) {
		warn(ctx, `Unresolved file reference in ${ctx.fieldName}; preserving the reference`)
		return { type: reference.type, id: reference.id }
	}

	const attributes = resource.attributes || {}
	const uri = attributes.uri || {}
	let url = uri.url || uri.value || attributes.url || null
	if (typeof url === 'string' && url.startsWith('public://')) {
		url = `/sites/default/files/${url.slice('public://'.length)}`
	}
	const resolvedUrl = absoluteUrl(url, ctx.baseUrl)
	let filename = attributes.filename || null
	if (!filename && resolvedUrl) {
		filename = decodeURIComponent(new URL(resolvedUrl).pathname.split('/').pop() || '')
	}
	const metadata = reference.meta || {}

	return {
		url: resolvedUrl,
		filename,
		mime: attributes.filemime || attributes.mime || null,
		size: attributes.filesize ?? attributes.size ?? null,
		alt: metadata.alt ?? attributes.alt ?? '',
		width: metadata.width ?? attributes.width ?? null,
		height: metadata.height ?? attributes.height ?? null,
	}
}

function filmValue(reference, ctx) {
	const film = ctx.indexById?.get(reference.id)
	if (!film) {
		warn(ctx, `Unresolved film reference in ${ctx.fieldName}; preserving the reference`)
		return { id: reference.id }
	}
	return {
		nid: film.nid,
		title: film.title,
		slug: film.slug,
		siteUrl: `${ctx.siteUrl.replace(/\/$/, '')}/film/${encodeURIComponent(film.slug || '')}`,
	}
}

function referenceValue(reference, ctx) {
	if (!reference || typeof reference !== 'object' || !reference.type || !reference.id) return reference
	if (reference.type.startsWith('taxonomy_term--')) {
		const resource = includedResource(reference, ctx)
		if (resource?.attributes?.name) return resource.attributes.name
		warn(ctx, `Unresolved taxonomy reference in ${ctx.fieldName}; preserving the reference`)
		return { type: reference.type, id: reference.id }
	}
	if (reference.type === 'file--file') return fileValue(reference, ctx)
	if (reference.type === 'node--film') return filmValue(reference, ctx)

	warn(ctx, `Unrecognized relationship type ${reference.type} in ${ctx.fieldName}; preserving the reference`)
	return { type: reference.type, id: reference.id }
}

function decodeEntity(entity) {
	if (entity[1] === '#') {
		const hexadecimal = entity[2]?.toLowerCase() === 'x'
		const digits = entity.slice(hexadecimal ? 3 : 2, -1)
		const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10)
		if (Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
			try {
				return String.fromCodePoint(codePoint)
			} catch {
				return entity
			}
		}
		return entity
	}
	return HTML_ENTITIES[entity.slice(1, -1).toLowerCase()] ?? entity
}

export function htmlToText(html) {
	return String(html ?? '')
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
		.replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr)\s*>/gi, ' ')
		.replace(/<br\s*\/?>/gi, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&(?:#(?:x[\da-f]+|\d+)|[a-z][\da-z]+);/gi, decodeEntity)
		.replace(/\s+/g, ' ')
		.trim()
}

export function normalizeValue(value, ctx = {}) {
	if (value === null || value === undefined || typeof value !== 'object') return value ?? null
	if (Array.isArray(value)) return value.map((item) => normalizeValue(item, ctx))
	if (value.type && value.id) return referenceValue(value, ctx)
	if ('first' in value && 'second' in value) return value
	if ('uri' in value && ('title' in value || 'options' in value)) {
		return { url: value.uri, title: value.title || '' }
	}
	if ('processed' in value || ('value' in value && 'format' in value)) {
		const html = value.processed ?? value.value ?? ''
		return { html, text: htmlToText(html) }
	}

	warn(ctx, `Unrecognized value shape for ${ctx.fieldName || 'unknown field'}; passing it through unchanged`)
	return value
}

export function parseVimeo(url) {
	if (typeof url !== 'string' || !url.startsWith('https://')) return null
	const regex = /(?:vimeo\.com\/)([^/?\s]+)(?:\/([^/?\s]+))?/
	const match = url.match(regex)
	if (!match) return null

	const [, videoId, hash = null] = match
	return {
		url,
		videoId,
		hash,
		playerUrl: `https://player.vimeo.com/video/${videoId}${hash ? `?h=${hash}` : ''}`,
	}
}

function relationshipValue(data, ctx) {
	if (data === null || data === undefined) return null
	if (Array.isArray(data)) return data.map((reference) => normalizeValue(reference, ctx))
	return normalizeValue(data, ctx)
}

function fieldValue(fieldName, value, ctx) {
	if (fieldName === 'field_site_collection' && value !== null && value !== undefined) {
		return { raw: value, display: COLLECTION_LABELS[value] || null }
	}
	return normalizeValue(value, { ...ctx, fieldName })
}

function slugFromPath(path, fallback) {
	const alias = path?.alias
	if (alias) {
		const segments = alias.split('/').filter(Boolean)
		const segment = segments[segments.length - 1]
		try {
			return segment ? decodeURIComponent(segment) : null
		} catch {
			return segment || null
		}
	}
	return fallback || null
}

export function normalizeFilm(doc, { baseUrl, siteUrl, indexById = new Map(), warn: warning } = {}) {
	const resource = doc.data || doc
	const attributes = resource.attributes || {}
	const relationships = resource.relationships || {}
	const includedById = new Map((doc.included || []).map((item) => [`${item.type}:${item.id}`, item]))
	const slug = slugFromPath(attributes.path, indexById.get(resource.id)?.slug)
	const normalizedSiteUrl = siteUrl.replace(/\/$/, '')
	const context = { baseUrl, siteUrl: normalizedSiteUrl, includedById, indexById, warn: warning }
	const fieldNames = new Set([
		...Object.keys(attributes).filter((name) => !SYSTEM_ATTRIBUTES.has(name)),
		...Object.keys(relationships).filter((name) => name !== 'node_type'),
	])
	const orderedFields = [
		...Object.keys(FIELD_LABELS).filter((name) => fieldNames.has(name)),
		...Array.from(fieldNames).filter((name) => !FIELD_LABELS[name]).sort(),
	]
	const entries = new Map()

	for (const fieldName of orderedFields) {
		const { label, known } = labelFor(fieldName)
		if (!known) warn(context, `No French label is mapped for ${fieldName}; using "${label}"`)
		const value = Object.hasOwn(attributes, fieldName)
			? fieldValue(fieldName, attributes[fieldName], context)
			: relationshipValue(relationships[fieldName]?.data, { ...context, fieldName })
		entries.set(fieldName, { label, value })
	}

	const { label: titleLabel, known: titleLabelKnown } = labelFor('title')
	if (!titleLabelKnown) warn(context, 'No French label is mapped for title; using "Titre principal"')
	entries.set('title', { label: titleLabel, value: attributes.title })

	const vimeoField = entries.get('field_url_interne')?.value
	const firstVimeo = Array.isArray(vimeoField) ? vimeoField[0] : vimeoField
	const vimeo = parseVimeo(firstVimeo?.url || firstVimeo?.uri)
	const stillValue = entries.get('field_site_photogramme')?.value
	const photogramme = Array.isArray(stillValue) ? stillValue[0] || null : stillValue || null
	const sections = buildSections(entries, { warn: (message) => warn(context, message) })

	return {
		id: resource.id,
		nid: attributes.drupal_internal__nid,
		title: attributes.title,
		slug,
		siteUrl: slug ? `${normalizedSiteUrl}/film/${encodeURIComponent(slug)}` : normalizedSiteUrl,
		created: attributes.created,
		changed: attributes.changed,
		vimeo,
		photogramme,
		sections,
	}
}
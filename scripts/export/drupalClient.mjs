const INDEX_FIELDS = [
	'drupal_internal__nid',
	'title',
	'path',
	'field_site_collection',
	'field_annees_de_sortie',
	'field_site_visible',
	'field_site_thematique',
].join(',')

const ENV_VARIABLES = [
	'NEXT_PUBLIC_DRUPAL_BASE_URL',
	'NEXT_PUBLIC_DRUPAL_USERNAME',
	'NEXT_PUBLIC_DRUPAL_PASSWORD',
]

export function createClient(env = process.env) {
	const missingVariable = ENV_VARIABLES.find((name) => !env[name]?.trim())
	if (missingVariable) {
		throw new Error(`Missing required environment variable: ${missingVariable}`)
	}

	const baseUrl = env.NEXT_PUBLIC_DRUPAL_BASE_URL.replace(/\/$/, '')
	const authorization = `Basic ${Buffer.from(
		`${env.NEXT_PUBLIC_DRUPAL_USERNAME}:${env.NEXT_PUBLIC_DRUPAL_PASSWORD}`
	).toString('base64')}`

	return {
		baseUrl,
		async getJson(urlOrPath) {
			const url = new URL(urlOrPath, `${baseUrl}/`)
			const response = await fetch(url, {
				method: 'GET',
				headers: {
					Accept: 'application/vnd.api+json',
					Authorization: authorization,
				},
			})

			if (!response.ok) {
				throw new Error(`Drupal request failed with HTTP ${response.status}`)
			}

			return response.json()
		},
	}
}

export async function fetchAllPages(client, path, params = {}) {
	const firstUrl = new URL(path, `${client.baseUrl}/`)
	for (const [name, value] of Object.entries(params)) {
		if (value !== undefined && value !== null) {
			firstUrl.searchParams.set(name, String(value))
		}
	}

	const data = []
	const included = []
	let nextUrl = firstUrl.toString()

	while (nextUrl) {
		const document = await client.getJson(nextUrl)
		data.push(...(document.data || []))
		included.push(...(document.included || []))
		nextUrl = document.links?.next
			? new URL(document.links.next, nextUrl).toString()
			: null
	}

	return { data, included }
}

function parseYear(value) {
	if (value === null || value === undefined) return null
	if (Array.isArray(value)) {
		for (const item of value) {
			const year = parseYear(item)
			if (year !== null) return year
		}
		return null
	}
	if (typeof value === 'object') {
		for (const item of Object.values(value)) {
			const year = parseYear(item)
			if (year !== null) return year
		}
		return null
	}
	const match = String(value).match(/\b(\d{4})\b/)
	return match ? Number(match[1]) : null
}

function normalizeVisible(value) {
	return value === true || value === 1 || value === '1' || value === 'true'
}

export async function fetchFilmIndex(client) {
	const { data, included } = await fetchAllPages(client, '/jsonapi/node/film', {
		'fields[node--film]': INDEX_FIELDS,
		include: 'field_site_thematique',
		'page[limit]': 400,
	})
	const includedById = new Map((included || []).map((resource) => [`${resource.type}:${resource.id}`, resource]))

	return data.map((resource) => {
		const attributes = resource.attributes || {}
		const relationshipData = resource.relationships?.field_site_thematique?.data
		const themeRefs = Array.isArray(relationshipData)
			? relationshipData
			: relationshipData
				? [relationshipData]
				: []
		const thematiques = themeRefs
			.map((ref) => includedById.get(`${ref.type}:${ref.id}`)?.attributes?.name || ref.attributes?.name)
			.filter(Boolean)
		let slug = null
		const alias = attributes.path?.alias
		if (alias) {
			const segments = alias.split('/').filter(Boolean)
			const segment = segments[segments.length - 1]
			try {
				slug = segment ? decodeURIComponent(segment) : null
			} catch {
				slug = segment || null
			}
		}

		return {
			id: resource.id,
			nid: attributes.drupal_internal__nid,
			title: attributes.title,
			slug,
			collection: attributes.field_site_collection ?? null,
			year: parseYear(attributes.field_annees_de_sortie),
			visible: normalizeVisible(attributes.field_site_visible),
			thematiques,
		}
	})
}

export function relationshipNames(doc, exclude = []) {
	const excluded = new Set(['node_type', 'field_films_relies', ...exclude])
	return Object.keys(doc.data?.relationships || {}).filter((name) => !excluded.has(name))
}

export async function fetchFilmDetail(client, uuid, include) {
	const url = new URL(`/jsonapi/node/film/${encodeURIComponent(uuid)}`, `${client.baseUrl}/`)
	const relationshipList = Array.isArray(include) ? include.join(',') : include
	if (relationshipList) url.searchParams.set('include', relationshipList)

	let lastError
	for (let attempt = 1; attempt <= 3; attempt += 1) {
		try {
			return await client.getJson(url.toString())
		} catch (error) {
			lastError = error
		}
	}

	throw new Error(`Failed to fetch film ${uuid} after 3 attempts: ${lastError?.message || 'unknown error'}`)
}
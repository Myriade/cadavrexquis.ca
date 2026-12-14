import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { FIELD_LABELS, labelFor } from '../fieldLabels.mjs'
import { htmlToText, normalizeFilm, normalizeValue, parseVimeo } from '../normalizeFilm.mjs'

const fixture = JSON.parse(await readFile(new URL('./fixtures/film.jsonapi.json', import.meta.url), 'utf8'))
const indexById = new Map([
	['film-a', { id: 'film-a', nid: 12, title: 'Film A', slug: 'mon-film' }],
	['film-b', { id: 'film-b', nid: 48, title: 'Film B', slug: 'autre-film' }],
])

function findSection(sections, sectionId) {
	for (const section of sections) {
		if (section.id === sectionId) return section
		const nested = findSection(section.sections || [], sectionId)
		if (nested) return nested
	}
	return null
}

function findField(film, fieldName) {
	for (const section of film.sections) {
		if (section.fields && Object.hasOwn(section.fields, fieldName)) return section.fields[fieldName]
		const nested = findField({ sections: section.sections || [] }, fieldName)
		if (nested) return nested
	}
	return undefined
}

function allFields(sections) {
	return sections.flatMap((section) => [
		...Object.values(section.fields || {}),
		...allFields(section.sections || []),
	])
}

test('htmlToText strips tags and decodes named and numeric entities', () => {
	assert.equal(htmlToText('<p>Bonjour &eacute;t&eacute; &amp; amis &#8217;</p>'), 'Bonjour été & amis ’')
	assert.equal(htmlToText('<p>A<br>B</p><script>hidden</script>'), 'A B')
})

test('parseVimeo returns a player URL with an optional hash', () => {
	assert.deepEqual(parseVimeo('https://vimeo.com/123456789/abcdef'), {
		url: 'https://vimeo.com/123456789/abcdef',
		videoId: '123456789',
		hash: 'abcdef',
		playerUrl: 'https://player.vimeo.com/video/123456789?h=abcdef',
	})
	assert.deepEqual(parseVimeo('https://vimeo.com/123456789'), {
		url: 'https://vimeo.com/123456789',
		videoId: '123456789',
		hash: null,
		playerUrl: 'https://player.vimeo.com/video/123456789',
	})
	assert.equal(parseVimeo('https://example.org/not-vimeo'), null)
})

test('normalizeValue preserves empty and scalar values, double fields, links, and rich text', () => {
	assert.equal(normalizeValue(null), null)
	assert.deepEqual(normalizeValue([]), [])
	assert.equal(normalizeValue('plain'), 'plain')
	assert.deepEqual(normalizeValue({ first: '16', second: 'mm' }), { first: '16', second: 'mm' })
	assert.deepEqual(normalizeValue({ uri: 'https://example.org', title: 'Site', options: {} }), {
		url: 'https://example.org',
		title: 'Site',
	})
	assert.deepEqual(normalizeValue({ value: 'Texte', format: 'plain_text', processed: '<p>Texte</p>' }), {
		html: '<p>Texte</p>',
		text: 'Texte',
	})
})

test('normalizeFilm resolves fields, terms, file and film references and labels every field', () => {
	const warnings = []
	const film = normalizeFilm(fixture, {
		baseUrl: 'https://drupal.example',
		siteUrl: 'https://cadavrexquis.ca/',
		indexById,
		warn: (message) => warnings.push(message),
	})

	assert.equal(film.id, 'film-a')
	assert.equal(film.nid, 12)
	assert.equal(film.title, 'Film A')
	assert.equal(film.slug, 'mon-film')
	assert.equal(film.siteUrl, 'https://cadavrexquis.ca/film/mon-film')
	assert.equal(film.created, '2025-01-01T12:00:00+00:00')
	assert.deepEqual(film.vimeo, {
		url: 'https://vimeo.com/123456789/abcdef',
		videoId: '123456789',
		hash: 'abcdef',
		playerUrl: 'https://player.vimeo.com/video/123456789?h=abcdef',
	})
	assert.deepEqual(film.photogramme, {
		url: 'https://drupal.example/sites/default/files/photogramme.jpg',
		filename: 'photogramme.jpg',
		mime: 'image/jpeg',
		size: 123456,
		alt: 'Photogramme',
		width: 1920,
		height: 1080,
	})
	assert.deepEqual(findField(film, 'field_site_thematique'), { label: 'Catégorie thématique', value: 'Cinéma québécois' })
	assert.deepEqual(findField(film, 'field_realisation').value, ['Nom A', 'Nom B'])
	assert.deepEqual(findField(film, 'field_format').value, { first: '16', second: 'mm' })
	assert.deepEqual(findField(film, 'field_url').value, { url: 'https://example.org/film', title: 'Institution' })
	assert.deepEqual(findField(film, 'field_site_collection').value, { raw: 'collection', display: 'Collection' })
	assert.deepEqual(findField(film, 'field_films_relies').value, [{
		nid: 48,
		title: 'Film B',
		slug: 'autre-film',
		siteUrl: 'https://cadavrexquis.ca/film/autre-film',
	}])
	assert.equal(findField(film, 'field_langue').value, null)
	assert.deepEqual(findField(film, 'field_lieux').value, [])
	assert.deepEqual(findField(film, 'title'), { label: 'Titre principal', value: 'Film A' })
	assert.equal(findSection(film.sections, 'group_titres').fields.title.value, film.title)
	assert.equal(findSection(film.sections, 'group_5_traitement_et_statut'), null)
	assert.equal(findSection(film.sections, 'hors_formulaire'), null)
	assert.equal(findField(film, 'field_url_interne'), undefined)
	assert.equal(findField(film, 'body'), undefined)
	assert.equal(findField(film, 'field_unknown_shape'), undefined)
	assert.ok(allFields(film.sections).every((field) => typeof field.label === 'string' && field.label.length > 0))
	assert.equal(film.fields, undefined)
	assert.ok(warnings.some((message) => message.includes('field_unknown_shape')))
	assert.ok(warnings.some((message) => message.includes('No French label')))
	assert.ok(warnings.some((message) => message.includes('field_unknown_shape') && message.includes('not exported')))
})

test('normalizeFilm returns null Vimeo and still image when those values are absent', () => {
	const withoutMedia = structuredClone(fixture)
	withoutMedia.data.attributes.field_url_interne = []
	withoutMedia.data.relationships.field_site_photogramme.data = null
	const film = normalizeFilm(withoutMedia, {
		baseUrl: 'https://drupal.example',
		siteUrl: 'https://cadavrexquis.ca',
		indexById,
		warn: () => {},
	})
	assert.equal(film.vimeo, null)
	assert.equal(film.photogramme, null)
})

test('labelFor derives a label for unmapped field names', () => {
	assert.deepEqual(labelFor('field_new_machine_name'), { label: 'New machine name', known: false })
	assert.equal(FIELD_LABELS.field_site_visible, 'Visible sur le site public')
})

test('all observed film fields have a French label', () => {
	const observedFields = [
		'field_annees_de_sortie', 'field_site_collection', 'field_site_visible', 'body', 'field_annees_de_production',
		'field_commentaires', 'field_cote', 'field_credits_notes', 'field_dates_de_production_estime', 'field_descriptions_autres',
		'field_descriptions_cadavrexquis', 'field_duree', 'field_edge_code', 'field_emplacements', 'field_liens_avec_d_autres_films',
		'field_lieux', 'field_longueur_metrage', 'field_longueur_nombre_de_bobines', 'field_longueur_pietage', 'field_notes',
		'field_numero_identification', 'field_resume_de_l_institution_de', 'field_statut_legal', 'field_titres_alternatifs',
		'field_titre_attribue', 'field_titre_de_serie', 'field_traitement', 'field_url', 'field_url_interne', 'promote', 'sticky',
		'field_site_thematique', 'field_autres', 'field_commanditaires', 'field_consultants', 'field_direction_de_la_photograph',
		'field_distribution', 'field_effets_speciaux_et_animati', 'field_emulsion', 'field_fabricant', 'field_films_relies',
		'field_format', 'field_format_de_production', 'field_institution_detentrice', 'field_jeu', 'field_langue', 'field_langues',
		'field_montage', 'field_musique', 'field_narration', 'field_participation', 'field_pays_origine', 'field_personnes',
		'field_production', 'field_ratio', 'field_realisation', 'field_scenario', 'field_site_photogramme', 'field_son',
		'field_son_sound', 'field_type_d_image', 'field_vedettes_matiere',
	]

	assert.deepEqual(observedFields.filter((fieldName) => !FIELD_LABELS[fieldName]), [])
})
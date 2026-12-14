import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_LABELS } from '../fieldLabels.mjs'
import { buildSections, EXCLUDED_SECTION_IDS, FORM_SECTIONS, UNGROUPED_SECTION } from '../formStructure.mjs'

function allSections(sections = FORM_SECTIONS) {
	return sections.flatMap((section) => [section, ...allSections(section.sections || [])])
}

function allFieldNames(sections) {
	return sections.flatMap((section) => [
		...(Array.isArray(section.fields) ? section.fields : Object.keys(section.fields || {})),
		...allFieldNames(section.sections || []),
	])
}

test('form sections follow the Drupal order and nest the three work-description subsections', () => {
	assert.deepEqual(FORM_SECTIONS.map(({ id }) => id), [
		'group_pour_le_site_public',
		'group_identification',
		'group_description_manifestation',
		'group_description_de_l_oeuvre_fi',
		'group_4_vedettes_matieres',
		'group_5_traitement_et_statut',
		'group_6_commentaires',
	])
	const workDescription = FORM_SECTIONS.find(({ id }) => id === 'group_description_de_l_oeuvre_fi')
	assert.equal(Object.hasOwn(workDescription, 'fields'), false)
	assert.deepEqual(workDescription.sections.map(({ id }) => id), [
		'group_titres',
		'group_credits_credits',
		'group_donnees_de_production_prod',
	])
})

test('each configured field appears exactly once, including fields outside the form', () => {
	const fieldNames = allFieldNames([...FORM_SECTIONS, UNGROUPED_SECTION])
	assert.equal(new Set(fieldNames).size, fieldNames.length)
	assert.deepEqual(fieldNames.sort(), Object.keys(FIELD_LABELS).sort())
})

test('every field label has a place in the form structure', () => {
	const fieldNames = new Set(allFieldNames([...FORM_SECTIONS, UNGROUPED_SECTION]))
	assert.deepEqual(Object.keys(FIELD_LABELS).filter((fieldName) => !fieldNames.has(fieldName)), [])
})

test('only sections 0, 2 and 5 have their Drupal help text', () => {
	const descriptions = Object.fromEntries(allSections([...FORM_SECTIONS, UNGROUPED_SECTION]).map(({ id, description }) => [id, description]))
	assert.deepEqual(descriptions, {
		group_pour_le_site_public: 'Pour la section «À voir aussi», renseignez le champ «Liens avec d’autres films» au bas de la section 5.\nPour la vidéo à présenter au public depuis Vimeo, renseignez le champ «URL du film» dans le section 5.\n(À noter : les informations entrées ici seront visibles progressivement sur le site public, il peut y avoir des délais)',
		group_identification: null,
		group_description_manifestation: 'Une manifestation est un objet ou un support physique sur lequel est une œuvre est inscrite. Dans le cadre de ce projet, les manifestations seront des bobines ou des ensembles de bobines (les multiples bobines d’un long métrage, par exemple).',
		group_description_de_l_oeuvre_fi: null,
		group_titres: null,
		group_credits_credits: null,
		group_donnees_de_production_prod: null,
		group_4_vedettes_matieres: null,
		group_5_traitement_et_statut: 'Note : ce module est confidentiel pour les membres de l’équipe du projet.',
		group_6_commentaires: null,
		hors_formulaire: null,
	})
})

test('buildSections leaves out section 5 and the out-of-form section, without warnings', () => {
	const entries = new Map(Object.entries(FIELD_LABELS).map(([fieldName, label]) => [fieldName, { label, value: null }]))
	const warnings = []
	const sections = buildSections(entries, { warn: (message) => warnings.push(message) })
	const exportedFields = allFieldNames(sections)
	const excludedFields = allFieldNames(allSections([...FORM_SECTIONS, UNGROUPED_SECTION]).filter(({ id }) => EXCLUDED_SECTION_IDS.has(id)))

	assert.deepEqual([...EXCLUDED_SECTION_IDS].sort(), ['group_5_traitement_et_statut', 'hors_formulaire'])
	assert.deepEqual(sections.map(({ id }) => id), [
		'group_pour_le_site_public',
		'group_identification',
		'group_description_manifestation',
		'group_description_de_l_oeuvre_fi',
		'group_4_vedettes_matieres',
		'group_6_commentaires',
	])
	assert.deepEqual(excludedFields, [
		'field_traitement',
		'field_statut_legal',
		'field_comite_d_ethique',
		'field_comite_d_ethique_notes',
		'field_notes',
		'field_emplacements',
		'field_url_interne',
		'field_liens_avec_d_autres_films',
		'body',
		'promote',
	])
	assert.deepEqual(exportedFields.filter((fieldName) => excludedFields.includes(fieldName)), [])
	assert.equal(exportedFields.length, Object.keys(FIELD_LABELS).length - excludedFields.length)
	assert.deepEqual(warnings, [])
})

test('buildSections omits missing form fields and unlisted entries, with a warning for each', () => {
	const entries = new Map([
		['body', { label: 'Corps', value: null }],
		['promote', { label: 'Promu en page d’accueil', value: false }],
		['field_z_unknown', { label: 'Z unknown', value: 'z' }],
		['field_a_unknown', { label: 'A unknown', value: 'a' }],
	])
	const warnings = []
	const sections = buildSections(entries, { warn: (message) => warnings.push(message) })
	const titles = sections[3].sections[0]

	assert.deepEqual(titles.fields, {})
	assert.deepEqual(allFieldNames(sections), [])
	assert.equal(sections.some(({ id }) => id === 'hors_formulaire'), false)
	assert.ok(warnings.some((message) => message.includes('title')))
	assert.equal(warnings.some((message) => message.includes('field_comite_d_ethique')), false)
	assert.equal(warnings.some((message) => message.includes('body') || message.includes('promote')), false)
	assert.ok(warnings.some((message) => message.includes('field_a_unknown') && message.includes('not exported')))
	assert.ok(warnings.some((message) => message.includes('field_z_unknown') && message.includes('not exported')))
})
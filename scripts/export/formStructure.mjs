export const FORM_SECTIONS = [
	{
		id: 'group_pour_le_site_public',
		label: '0. Pour le site public',
		description: 'Pour la section «À voir aussi», renseignez le champ «Liens avec d’autres films» au bas de la section 5.\nPour la vidéo à présenter au public depuis Vimeo, renseignez le champ «URL du film» dans le section 5.\n(À noter : les informations entrées ici seront visibles progressivement sur le site public, il peut y avoir des délais)',
		fields: ['field_site_visible', 'field_site_collection', 'field_site_photogramme', 'field_site_thematique', 'field_films_relies', 'sticky'],
	},
	{
		id: 'group_identification',
		label: '1. Identification',
		description: null,
		fields: ['field_numero_identification'],
	},
	{
		id: 'group_description_manifestation',
		label: '2. Description de la manifestation - Description of the film elements',
		description: 'Une manifestation est un objet ou un support physique sur lequel est une œuvre est inscrite. Dans le cadre de ce projet, les manifestations seront des bobines ou des ensembles de bobines (les multiples bobines d’un long métrage, par exemple).',
		fields: [
			'field_format',
			'field_son',
			'field_langues',
			'field_fabricant',
			'field_emulsion',
			'field_ratio',
			'field_type_d_image',
			'field_edge_code',
			'field_longueur_nombre_de_bobines',
			'field_longueur_metrage',
			'field_longueur_pietage',
			'field_duree',
			'field_institution_detentrice',
			'field_cote',
			'field_resume_de_l_institution_de',
			'field_url',
		],
	},
	{
		id: 'group_description_de_l_oeuvre_fi',
		label: '3. Description de l’œuvre - Film work description',
		description: null,
		sections: [
			{
				id: 'group_titres',
				label: '3.1 Titres - Titles',
				description: null,
				fields: ['title', 'field_titre_attribue', 'field_titres_alternatifs', 'field_titre_de_serie'],
			},
			{
				id: 'group_credits_credits',
				label: '3.2 Crédits - Credits',
				description: null,
				fields: [
					'field_production',
					'field_commanditaires',
					'field_distribution',
					'field_realisation',
					'field_scenario',
					'field_consultants',
					'field_narration',
					'field_direction_de_la_photograph',
					'field_son_sound',
					'field_musique',
					'field_montage',
					'field_effets_speciaux_et_animati',
					'field_jeu',
					'field_participation',
					'field_autres',
					'field_credits_notes',
				],
			},
			{
				id: 'group_donnees_de_production_prod',
				label: '3.3 Données de production - Production information',
				description: null,
				fields: [
					'field_pays_origine',
					'field_annees_de_production',
					'field_dates_de_production_estime',
					'field_annees_de_sortie',
					'field_format_de_production',
					'field_langue',
					'field_descriptions_cadavrexquis',
					'field_descriptions_autres',
				],
			},
		],
	},
	{
		id: 'group_4_vedettes_matieres',
		label: '4. Vedettes-matières - Subject headings',
		description: null,
		fields: ['field_vedettes_matiere', 'field_lieux', 'field_personnes'],
	},
	{
		id: 'group_5_traitement_et_statut',
		label: '5. Traitement et statut - Treatment and status',
		description: 'Note : ce module est confidentiel pour les membres de l’équipe du projet.',
		fields: [
			'field_traitement',
			'field_statut_legal',
			'field_comite_d_ethique',
			'field_comite_d_ethique_notes',
			'field_notes',
			'field_emplacements',
			'field_url_interne',
			'field_liens_avec_d_autres_films',
		],
	},
	{
		id: 'group_6_commentaires',
		label: '6. Commentaires - Comments',
		description: null,
		fields: ['field_commentaires'],
	},
]

export const UNGROUPED_SECTION = {
	id: 'hors_formulaire',
	label: 'Champs hors formulaire',
	description: null,
	fields: ['body', 'promote'],
}

export const EXCLUDED_SECTION_IDS = new Set(['group_5_traitement_et_statut', 'hors_formulaire'])

function listedFieldNames(sections) {
	return sections.flatMap((section) => [...(section.fields || []), ...listedFieldNames(section.sections || [])])
}

function isExported(section) {
	return !EXCLUDED_SECTION_IDS.has(section.id)
}

function buildSection(section, entries, warn) {
	const result = {
		id: section.id,
		label: section.label,
		description: section.description,
	}

	if (section.fields) {
		result.fields = {}
		for (const fieldName of section.fields) {
			if (entries.has(fieldName)) {
				result.fields[fieldName] = entries.get(fieldName)
			} else {
				warn(`Field ${fieldName} is listed in the form structure but was not returned by Drupal.`)
			}
		}
	}

	if (section.sections) {
		result.sections = section.sections.filter(isExported).map((child) => buildSection(child, entries, warn))
	}

	return result
}

export function buildSections(entries, { warn = console.warn } = {}) {
	const listedFields = new Set(listedFieldNames([...FORM_SECTIONS, UNGROUPED_SECTION]))
	const sections = FORM_SECTIONS.filter(isExported).map((section) => buildSection(section, entries, warn))
	const extraFields = Array.from(entries.keys())
		.filter((fieldName) => !listedFields.has(fieldName))
		.sort()

	if (!isExported(UNGROUPED_SECTION)) {
		for (const fieldName of extraFields) {
			warn(`Field ${fieldName} is not listed in the form structure; it is not exported.`)
		}
		return sections
	}

	const ungrouped = buildSection(UNGROUPED_SECTION, entries, warn)
	for (const fieldName of extraFields) {
		warn(`Field ${fieldName} is not listed in the form structure; adding it to "${UNGROUPED_SECTION.label}".`)
		ungrouped.fields[fieldName] = entries.get(fieldName)
	}

	return [...sections, ungrouped]
}
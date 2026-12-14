export const FIELD_LABELS = {
	field_annees_de_sortie: 'Années de sortie',
	field_annees_de_production: 'Années de production',
	field_autres: 'Autres (crédits)',
	body: 'Corps',
	field_comite_d_ethique: 'Comité d’éthique',
	field_comite_d_ethique_notes: 'Comité d’éthique : notes',
	field_commentaires: 'Commentaires',
	field_commanditaires: 'Commanditaires',
	field_consultants: 'Consultants',
	field_cote: 'Cote',
	field_credits_notes: 'Crédits : commentaires',
	field_dates_de_production_estime: 'Dates de production estimées',
	field_descriptions_autres: 'Descriptions et résumés copiés d’autres sources par l’équipe du projet',
	field_descriptions_cadavrexquis: 'Descriptions et résumés de l’équipe de Cadavre exquis',
	field_direction_de_la_photograph: 'Direction de la photographie',
	field_distribution: 'Distribution',
	field_duree: 'Durée',
	field_edge_code: 'Edge code (code en marge de la pellicule)',
	field_effets_speciaux_et_animati: 'Effets spéciaux et animation',
	field_emplacements: 'Emplacements',
	field_emulsion: 'Émulsion',
	field_fabricant: 'Fabricant de la pellicule',
	field_films_relies: 'Films reliés (À voir aussi)',
	field_format: 'Format de la copie',
	field_format_de_production: 'Format de production',
	field_institution_detentrice: 'Institution détentrice',
	field_jeu: 'Jeu',
	field_langue: 'Langues de l’œuvre',
	field_langues: 'Langues de la copie',
	field_liens_avec_d_autres_films: 'Liens avec d’autres films',
	field_lieux: 'Lieux (vedettes-matière)',
	field_longueur_metrage: 'Longueur : métrage',
	field_longueur_nombre_de_bobines: 'Longueur : nombre de bobines',
	field_longueur_pietage: 'Longueur : piétage',
	field_montage: 'Montage',
	field_musique: 'Musique',
	field_narration: 'Narration',
	field_notes: 'Notes (traitement et statut)',
	field_numero_identification: 'Numéro d’identification',
	field_participation: 'Participation',
	field_pays_origine: 'Pays d’origine',
	field_personnes: 'Personnes (vedettes-matière)',
	field_production: 'Production',
	promote: 'Promu en page d’accueil',
	field_ratio: 'Ratio',
	field_realisation: 'Réalisation',
	field_resume_de_l_institution_de: 'Résumé de l’institution détentrice',
	field_scenario: 'Scénario',
	field_site_collection: 'Collection ou Cadavre exquis',
	field_site_photogramme: 'Photogramme',
	field_site_thematique: 'Catégorie thématique',
	field_site_visible: 'Visible sur le site public',
	field_son: 'Son de la copie',
	field_son_sound: 'Son (personne)',
	field_statut_legal: 'Statut légal',
	sticky: 'Épinglé en haut des listes',
	title: 'Titre principal',
	field_titre_attribue: 'Titre attribué',
	field_titre_de_serie: 'Titre de série',
	field_titres_alternatifs: 'Titres alternatifs',
	field_traitement: 'Traitement',
	field_type_d_image: 'Type d’image',
	field_url: 'URL institutionnelle',
	field_url_interne: 'URL du film (Vimeo)',
	field_vedettes_matiere: 'Vedettes-matière',
}

export const COLLECTION_LABELS = {
	collection: 'Collection',
	cadavre_exquis: 'Cadavre exquis',
}

export function labelFor(fieldName) {
	if (FIELD_LABELS[fieldName]) {
		return { label: FIELD_LABELS[fieldName], known: true }
	}

	const derived = fieldName
		.replace(/^field_/, '')
		.replace(/_/g, ' ')
		.replace(/^./, (character) => character.toLocaleUpperCase())
	return { label: derived, known: false }
}
/**
 * Translated sort options for the block editor.
 */
import { __ } from '@wordpress/i18n';

import { SORT_VALUES, type SortValue } from './sort-values';

export interface SortOption {
	label: string;
	value: SortValue;
}

/**
 * Options for a SelectControl, in SORT_VALUES order.
 *
 * @return Options.
 */
export function getSortOptions(): SortOption[] {
	const labels: Record< SortValue, string > = {
		relevance: __( 'Best match', 'mdev-gb' ),
		newest: __( 'Newest first', 'mdev-gb' ),
		oldest: __( 'Oldest first', 'mdev-gb' ),
		'title-asc': __( 'Title (A–Z)', 'mdev-gb' ),
		'title-desc': __( 'Title (Z–A)', 'mdev-gb' ),
		'most-discussed': __( 'Most discussed', 'mdev-gb' ),
	};

	return SORT_VALUES.map( ( value ) => ( {
		value,
		label: labels[ value ],
	} ) );
}

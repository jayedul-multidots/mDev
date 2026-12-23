/**
 * Searchable company picker for mdsm/mdsm-company. Lists published companies
 * by title, asking the server as the user types.
 */
import { __ } from '@wordpress/i18n';
import { ComboboxControl } from '@wordpress/components';
import { useDebounce } from '@wordpress/compose';
import { store as coreStore } from '@wordpress/core-data';
import { useSelect } from '@wordpress/data';
import { useState } from '@wordpress/element';

import {
	POST_TYPE,
	SEARCH_PAGE_SIZE,
	companyIdFromValue,
	toCompanyOptions,
} from './company';

/** Milliseconds to wait after the last keystroke before searching. */
const SEARCH_DELAY = 300;

/**
 * Company picker.
 *
 * @param {Object}               props           Component props.
 * @param {number}               props.companyId Selected company ID, 0 for none.
 * @param {Object|undefined}     props.company   Selected company record, once loaded.
 * @param {(id: number) => void} props.onChange  Called with the new company ID (0 when cleared).
 * @param {string}               [props.help]    Help text under the field.
 * @return {Element} Picker.
 */
export default function CompanyPicker( {
	companyId,
	company,
	onChange,
	help,
} ) {
	const [ search, setSearch ] = useState( '' );
	const onFilterValueChange = useDebounce( setSearch, SEARCH_DELAY );

	const { companies, isLoading } = useSelect(
		( select ) => {
			const query = {
				per_page: SEARCH_PAGE_SIZE,
				status: 'publish',
				orderby: 'title',
				order: 'asc',
				_fields: 'id,title',
				...( search ? { search } : {} ),
			};
			const args = [ 'postType', POST_TYPE, query ];

			return {
				companies: select( coreStore ).getEntityRecords( ...args ),
				isLoading: ! select( coreStore ).hasFinishedResolution(
					'getEntityRecords',
					args
				),
			};
		},
		[ search ]
	);

	return (
		<ComboboxControl
			label={ __( 'Company', 'mdsm' ) }
			placeholder={ __( 'Search companies', 'mdsm' ) }
			help={ help }
			value={ companyId > 0 ? String( companyId ) : null }
			options={ toCompanyOptions( companies, company ) }
			onChange={ ( value ) => onChange( companyIdFromValue( value ) ) }
			onFilterValueChange={ onFilterValueChange }
			isLoading={ isLoading }
		/>
	);
}

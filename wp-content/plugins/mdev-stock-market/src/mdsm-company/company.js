/**
 * Helpers for the mdsm/mdsm-company editor: company records from the REST
 * API (`/wp/v2/mdsm-company`) to picker options, labels and front-end
 * visibility. Visibility mirrors MDSM\MdsmCompany\CompanyView in PHP.
 */
import { __ } from '@wordpress/i18n';
import { decodeEntities } from '@wordpress/html-entities';

/** Company post type key, as registered by MDSM\Setup\CompanyPostType. */
export const POST_TYPE = 'mdsm-company';

/** Most companies the picker asks the server for at a time. */
export const SEARCH_PAGE_SIZE = 20;

/**
 * The block shows nothing on the site for this company.
 *
 * @type {string}
 */
export const HIDDEN = 'hidden';

/**
 * The block shows the company's name and link, but not its description.
 *
 * @type {string}
 */
export const NAME_ONLY = 'name-only';

/**
 * The block shows the company's name, link and description.
 *
 * @type {string}
 */
export const FULL = 'full';

/**
 * Company name as plain text, with a fallback for untitled companies.
 *
 * Prefers the raw title (edit context); falls back to the rendered title
 * with HTML entities decoded.
 *
 * @param {Object|null|undefined} company Company record.
 * @return {string} Name.
 */
export function companyName( company ) {
	const title =
		company?.title?.raw ?? decodeEntities( company?.title?.rendered ?? '' );
	const name = typeof title === 'string' ? title.trim() : '';

	return name || __( '(no title)', 'mdsm' );
}

/**
 * Picker options for the companies found, keeping the selected company even
 * when the current search does not match it, so its name stays visible.
 *
 * @param {Array<Object>|null|undefined} companies Companies found.
 * @param {Object|null|undefined}        selected  Selected company record.
 * @return {Array<{value: string, label: string}>} Options, one per company.
 */
export function toCompanyOptions( companies, selected ) {
	const list = [ ...( companies ?? [] ) ];

	if (
		selected &&
		! list.some( ( company ) => company.id === selected.id )
	) {
		list.push( selected );
	}

	return list.map( ( company ) => ( {
		value: String( company.id ),
		label: companyName( company ),
	} ) );
}

/**
 * Company ID from a picker value; 0 when the selection was cleared.
 *
 * @param {string|null|undefined} value Picker value.
 * @return {number} Company ID, or 0.
 */
export function companyIdFromValue( value ) {
	const id = Number( value );

	return Number.isInteger( id ) && id > 0 ? id : 0;
}

/**
 * What the block shows on the site for a company: only published companies
 * are shown, and password-protected ones without their description.
 *
 * @param {Object} company Company record (edit context).
 * @return {string} HIDDEN, NAME_ONLY or FULL.
 */
export function companyVisibility( company ) {
	if ( company?.status !== 'publish' ) {
		return HIDDEN;
	}

	if ( company.password || company.content?.protected ) {
		return NAME_ONLY;
	}

	return FULL;
}

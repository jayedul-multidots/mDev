/**
 * Editor UI for mdsm/mdsm-company: pick a company in the block or the
 * sidebar, and preview it with the same markup render.php prints.
 */
import { __, sprintf } from '@wordpress/i18n';
import { InspectorControls, useBlockProps } from '@wordpress/block-editor';
import { Notice, PanelBody, Placeholder, Spinner } from '@wordpress/components';
import { useEntityRecord } from '@wordpress/core-data';
import { safeHTML } from '@wordpress/dom';
import { RawHTML } from '@wordpress/element';

import CompanyPicker from './company-picker';
import {
	FULL,
	HIDDEN,
	NAME_ONLY,
	POST_TYPE,
	companyName,
	companyVisibility,
} from './company';
import './editor.scss';

/**
 * Keep clicks on the preview link in the editor.
 *
 * @param {Event} event Click event.
 */
const preventNavigation = ( event ) => event.preventDefault();

/**
 * Editor notice when the site shows less than the preview does.
 *
 * @param {Object} props            Component props.
 * @param {string} props.visibility HIDDEN, NAME_ONLY or FULL.
 * @param {string} props.name       Company name.
 * @return {Element|null} Notice, or nothing when the site shows everything.
 */
function VisibilityNotice( { visibility, name } ) {
	if ( FULL === visibility ) {
		return null;
	}

	const message =
		HIDDEN === visibility
			? sprintf(
					/* translators: %s: company name. */
					__(
						'“%s” is not published, so this block shows nothing on the site.',
						'mdsm'
					),
					name
				)
			: sprintf(
					/* translators: %s: company name. */
					__(
						'“%s” is password protected, so only its name is shown on the site.',
						'mdsm'
					),
					name
				);

	return (
		<Notice status="warning" isDismissible={ false }>
			{ message }
		</Notice>
	);
}

/**
 * Preview of the selected company, matching render.php.
 *
 * @param {Object} props         Component props.
 * @param {Object} props.company Company record (edit context).
 * @return {Element} Preview.
 */
function CompanyPreview( { company } ) {
	const name = companyName( company );
	const visibility = companyVisibility( company );
	const description = company.content?.rendered ?? '';

	return (
		<>
			<VisibilityNotice visibility={ visibility } name={ name } />
			<h2 className="wp-block-mdsm-mdsm-company__name">
				<a href={ company.link } onClick={ preventNavigation }>
					{ name }
				</a>
			</h2>
			{ NAME_ONLY !== visibility && '' !== description.trim() && (
				<RawHTML className="wp-block-mdsm-mdsm-company__description">
					{ safeHTML( description ) }
				</RawHTML>
			) }
		</>
	);
}

/**
 * Block edit component.
 *
 * @param {Object}                                    props               Block edit props.
 * @param {{companyId: number}}                       props.attributes    Block attributes; companyId is 0 when none is selected.
 * @param {(attributes: {companyId: number}) => void} props.setAttributes Updates attributes.
 * @return {Element} Editor element.
 */
export default function Edit( { attributes, setAttributes } ) {
	const { companyId } = attributes;
	const blockProps = useBlockProps();
	const { record: company, hasResolved } = useEntityRecord(
		'postType',
		POST_TYPE,
		companyId,
		{ enabled: companyId > 0 }
	);

	const onChange = ( id ) => setAttributes( { companyId: id } );

	let body;
	if ( companyId > 0 && company ) {
		body = <CompanyPreview company={ company } />;
	} else if ( companyId > 0 && ! hasResolved ) {
		body = <Spinner />;
	} else {
		body = (
			<Placeholder
				icon="building"
				label={ __( 'Company', 'mdsm' ) }
				instructions={
					companyId > 0
						? __(
								'The selected company no longer exists. Choose another one.',
								'mdsm'
							)
						: __( 'Choose the company to show.', 'mdsm' )
				}
			>
				<CompanyPicker
					companyId={ companyId }
					company={ company }
					onChange={ onChange }
				/>
			</Placeholder>
		);
	}

	return (
		<>
			<InspectorControls>
				<PanelBody title={ __( 'Company', 'mdsm' ) }>
					<CompanyPicker
						companyId={ companyId }
						company={ company }
						onChange={ onChange }
						help={ __(
							'Only published companies are listed.',
							'mdsm'
						) }
					/>
				</PanelBody>
			</InspectorControls>
			<div { ...blockProps }>{ body }</div>
		</>
	);
}

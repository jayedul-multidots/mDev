/**
 * Editor UI for the mdev-gb/helpful-poll block.
 */
import { __, sprintf } from '@wordpress/i18n';
import {
	InspectorControls,
	RichText,
	useBlockProps,
} from '@wordpress/block-editor';
import type { BlockEditProps } from '@wordpress/blocks';
import { PanelBody, TextControl } from '@wordpress/components';
import { useEntityProp } from '@wordpress/core-data';

import { readCounts } from './lib/counts';

/** Attributes, as declared in block.json. Empty means "use the default". */
export type HelpfulPollAttributes = {
	question: string;
	yesLabel: string;
	noLabel: string;
	thanksMessage: string;
};

const DEFAULTS: HelpfulPollAttributes = {
	question: __( 'Was this article helpful?', 'mdev-gb' ),
	yesLabel: __( 'Yes', 'mdev-gb' ),
	noLabel: __( 'No', 'mdev-gb' ),
	thanksMessage: __( 'Thanks for your feedback!', 'mdev-gb' ),
};

interface ResultsProps {
	postId: number | string;
	postType: string;
}

/**
 * Current counts for the post being edited, read from its meta (exposed to
 * editors only; see src/HelpfulPoll/VoteCounts.php).
 *
 * @param props          Props.
 * @param props.postId   Post ID.
 * @param props.postType Post type.
 * @return Results.
 */
function Results( { postId, postType }: ResultsProps ) {
	const [ meta ] = useEntityProp( 'postType', postType, 'meta', postId );
	const counts = readCounts( meta );

	if ( ! counts ) {
		return (
			<p>
				{ __(
					'Results are available once the post is saved.',
					'mdev-gb'
				) }
			</p>
		);
	}

	return (
		<ul className="wp-block-mdev-gb-helpful-poll__results">
			<li>
				{ sprintf(
					/* translators: %d: number of "Yes" answers. */
					__( 'Yes: %d', 'mdev-gb' ),
					counts.yes
				) }
			</li>
			<li>
				{ sprintf(
					/* translators: %d: number of "No" answers. */
					__( 'No: %d', 'mdev-gb' ),
					counts.no
				) }
			</li>
		</ul>
	);
}

export default function Edit( {
	attributes,
	setAttributes,
	context,
}: BlockEditProps< HelpfulPollAttributes > ) {
	const blockProps = useBlockProps();
	// From `usesContext` in block.json: a number for posts, a string ID for
	// templates in the site editor.
	const postId =
		typeof context.postId === 'number' || typeof context.postId === 'string'
			? context.postId
			: null;
	const postType =
		typeof context.postType === 'string' ? context.postType : null;
	const label = ( key: 'yesLabel' | 'noLabel' ) =>
		attributes[ key ] || DEFAULTS[ key ];

	return (
		<>
			<InspectorControls>
				<PanelBody title={ __( 'Settings', 'mdev-gb' ) }>
					<TextControl
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						label={ __( 'Yes button label', 'mdev-gb' ) }
						placeholder={ DEFAULTS.yesLabel }
						value={ attributes.yesLabel }
						onChange={ ( yesLabel ) =>
							setAttributes( { yesLabel } )
						}
					/>
					<TextControl
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						label={ __( 'No button label', 'mdev-gb' ) }
						placeholder={ DEFAULTS.noLabel }
						value={ attributes.noLabel }
						onChange={ ( noLabel ) => setAttributes( { noLabel } ) }
					/>
					<TextControl
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						label={ __( 'Thank-you message', 'mdev-gb' ) }
						help={ __(
							'Shown after the visitor answers.',
							'mdev-gb'
						) }
						placeholder={ DEFAULTS.thanksMessage }
						value={ attributes.thanksMessage }
						onChange={ ( thanksMessage ) =>
							setAttributes( { thanksMessage } )
						}
					/>
				</PanelBody>
				<PanelBody title={ __( 'Results', 'mdev-gb' ) }>
					{ postId && postType ? (
						<Results postId={ postId } postType={ postType } />
					) : (
						<p>
							{ __(
								'Results are shown when editing a post.',
								'mdev-gb'
							) }
						</p>
					) }
				</PanelBody>
			</InspectorControls>
			<div { ...blockProps }>
				<RichText
					tagName="p"
					className="wp-block-mdev-gb-helpful-poll__question"
					aria-label={ __( 'Question', 'mdev-gb' ) }
					placeholder={ DEFAULTS.question }
					allowedFormats={ [ 'core/bold', 'core/italic' ] }
					withoutInteractiveFormatting
					value={ attributes.question }
					onChange={ ( question ) => setAttributes( { question } ) }
				/>
				<div className="wp-block-mdev-gb-helpful-poll__buttons">
					{ /* Preview only: votes are recorded on the published post. */ }
					<span className="wp-block-mdev-gb-helpful-poll__button wp-element-button">
						{ label( 'yesLabel' ) }
					</span>
					<span className="wp-block-mdev-gb-helpful-poll__button wp-element-button">
						{ label( 'noLabel' ) }
					</span>
				</div>
			</div>
		</>
	);
}

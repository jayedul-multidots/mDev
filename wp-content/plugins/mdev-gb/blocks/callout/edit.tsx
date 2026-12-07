/**
 * Editor UI for the mdev-gb/callout block.
 */
import { __ } from '@wordpress/i18n';
import {
	InspectorControls,
	RichText,
	useBlockProps,
	useInnerBlocksProps,
	type TemplateItem,
} from '@wordpress/block-editor';
import type { BlockEditProps } from '@wordpress/blocks';
import { PanelBody, SelectControl } from '@wordpress/components';

import { getToneOptions, normalizeTone, type Tone } from './tones';
import './editor.scss';

/** Attributes, as declared in block.json. */
export type CalloutAttributes = {
	tone: Tone;
	heading: string;
};

const TEMPLATE: TemplateItem[] = [
	[
		'core/paragraph',
		{ placeholder: __( 'Write the callout message…', 'mdev-gb' ) },
	],
];

export default function Edit( {
	attributes,
	setAttributes,
}: BlockEditProps< CalloutAttributes > ) {
	const tone = normalizeTone( attributes.tone );
	const blockProps = useBlockProps( {
		className: `is-tone-${ tone }`,
		role: 'note',
	} );
	const innerBlocksProps = useInnerBlocksProps(
		{ className: 'wp-block-mdev-gb-callout__content' },
		{ template: TEMPLATE }
	);

	return (
		<>
			<InspectorControls>
				<PanelBody title={ __( 'Settings', 'mdev-gb' ) }>
					<SelectControl
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						label={ __( 'Tone', 'mdev-gb' ) }
						value={ tone }
						options={ getToneOptions() }
						onChange={ ( value ) =>
							setAttributes( { tone: normalizeTone( value ) } )
						}
					/>
				</PanelBody>
			</InspectorControls>
			<div { ...blockProps }>
				<RichText
					tagName="p"
					className="wp-block-mdev-gb-callout__heading"
					aria-label={ __( 'Callout heading', 'mdev-gb' ) }
					placeholder={ __( 'Heading (optional)', 'mdev-gb' ) }
					allowedFormats={ [
						'core/bold',
						'core/italic',
						'core/link',
					] }
					value={ attributes.heading }
					onChange={ ( heading ) => setAttributes( { heading } ) }
				/>
				<div { ...innerBlocksProps } />
			</div>
		</>
	);
}

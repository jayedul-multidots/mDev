/**
 * Registers the mdev-gb/callout block.
 */
import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks';

import Edit, { type CalloutAttributes } from './edit';
import save from './save';
import metadata from './block.json';
import './style.scss';

// Title, category and attributes come from block.json, which PHP registers,
// so the editor script supplies only the UI.
const settings: Partial< BlockConfiguration< CalloutAttributes > > = {
	edit: Edit,
	save,
};

registerBlockType< CalloutAttributes >(
	metadata.name,
	settings as BlockConfiguration< CalloutAttributes >
);

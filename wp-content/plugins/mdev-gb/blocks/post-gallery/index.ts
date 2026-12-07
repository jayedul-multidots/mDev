/**
 * Registers the mdev-gb/post-gallery block (dynamic: rendered in PHP).
 */
import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks';

import Edit, { type PostGalleryAttributes } from './edit';
import metadata from './block.json';
import './style.scss';

// Title, category and attributes come from block.json, which PHP registers,
// so the editor script supplies only the UI.
const settings: Partial< BlockConfiguration< PostGalleryAttributes > > = {
	edit: Edit,
	save: () => null,
};

registerBlockType< PostGalleryAttributes >(
	metadata.name,
	settings as BlockConfiguration< PostGalleryAttributes >
);

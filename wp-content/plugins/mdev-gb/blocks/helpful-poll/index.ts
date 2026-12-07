/**
 * Registers the mdev-gb/helpful-poll block (dynamic: rendered in PHP).
 */
import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks';

import Edit, { type HelpfulPollAttributes } from './edit';
import metadata from './block.json';
import './style.scss';

// Title, category and attributes come from block.json, which PHP registers,
// so the editor script supplies only the UI.
const settings: Partial< BlockConfiguration< HelpfulPollAttributes > > = {
	edit: Edit,
	save: () => null,
};

registerBlockType< HelpfulPollAttributes >(
	metadata.name,
	settings as BlockConfiguration< HelpfulPollAttributes >
);

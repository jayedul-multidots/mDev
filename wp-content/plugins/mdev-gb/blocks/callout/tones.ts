/**
 * Tone values for the callout block.
 * Keep in sync with block.json and src/Blocks/Callout/Tone.php.
 */
import { __ } from '@wordpress/i18n';

export const TONES = [ 'info', 'success', 'warning', 'danger' ] as const;

export type Tone = ( typeof TONES )[ number ];

export const DEFAULT_TONE: Tone = 'info';

export interface ToneOption {
	label: string;
	value: Tone;
}

/**
 * Whether a value is an allowed tone.
 *
 * @param value Raw value.
 * @return True for an allowed tone.
 */
function isTone( value: unknown ): value is Tone {
	return ( TONES as readonly unknown[] ).includes( value );
}

/**
 * Normalize an arbitrary value to an allowed tone.
 *
 * @param value Raw value.
 * @return An allowed tone.
 */
export function normalizeTone( value: unknown ): Tone {
	return isTone( value ) ? value : DEFAULT_TONE;
}

/**
 * Options for the tone SelectControl.
 *
 * @return Options.
 */
export function getToneOptions(): ToneOption[] {
	return [
		{ label: __( 'Information', 'mdev-gb' ), value: 'info' },
		{ label: __( 'Success', 'mdev-gb' ), value: 'success' },
		{ label: __( 'Warning', 'mdev-gb' ), value: 'warning' },
		{ label: __( 'Important', 'mdev-gb' ), value: 'danger' },
	];
}

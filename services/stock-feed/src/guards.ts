/**
 * Type guards for data from outside the process (HTTP bodies, WebSocket
 * messages), which is `unknown` until checked.
 */

/**
 * Whether a value is a non-null object whose properties can be read.
 *
 * @param value Value to check.
 * @return True for objects (including arrays), false for null and primitives.
 */
export function isRecord( value: unknown ): value is Record< string, unknown > {
	return typeof value === 'object' && value !== null;
}

/**
 * Whether a value is an integer of at least zero.
 *
 * @param value Value to check.
 * @return True for 0, 1, 2, ...
 */
export function isCount( value: unknown ): value is number {
	return typeof value === 'number' && Number.isInteger( value ) && value >= 0;
}

/**
 * Exponential backoff with "equal jitter".
 */

export interface BackoffOptions {
	/** Delay ceiling of the first retry, in ms. */
	baseMs?: number;
	/** Upper bound for any delay, in ms. */
	maxMs?: number;
	/** Returns a number in [0, 1). */
	random?: () => number;
}

/**
 * The delay for attempt n is half of min( max, base * 2^(n-1) ) plus a random
 * share of the other half, so clients that failed together do not retry
 * together.
 *
 * @param attempt        1 for the first retry, 2 for the second, ...
 * @param options        Options.
 * @param options.baseMs
 * @param options.maxMs
 * @param options.random
 * @return Delay in milliseconds.
 */
export function backoffDelay(
	attempt: number,
	{ baseMs = 1000, maxMs = 60_000, random = Math.random }: BackoffOptions = {}
): number {
	const exponent = Math.max( 0, Math.floor( attempt ) - 1 );
	const ceiling = Math.min( maxMs, baseMs * 2 ** exponent );
	const half = ceiling / 2;

	return Math.round( half + random() * half );
}

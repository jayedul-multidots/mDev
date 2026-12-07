/**
 * "Latest request wins": starting a request aborts the previous one, and a
 * response that finishes after a newer request started is reported as STALE
 * so it can never overwrite newer results (e.g. fast typing in search).
 */

export const STALE = Symbol( 'stale' );

export type Stale = typeof STALE;

export interface LatestRequest {
	/** Run a task, aborting the previous one; STALE when superseded. */
	run: < T >(
		task: ( signal: AbortSignal ) => Promise< T >
	) => Promise< T | Stale >;
	/** Abort the in-flight task. */
	abort: () => void;
	/** Whether a task is in flight. */
	isPending: () => boolean;
}

const isAbortError = ( error: unknown ): boolean =>
	typeof error === 'object' &&
	error !== null &&
	'name' in error &&
	error.name === 'AbortError';

/**
 * @param createController AbortController factory (for tests).
 * @return Runner.
 */
export function createLatestRequest(
	createController: () => AbortController = () => new AbortController()
): LatestRequest {
	let current: AbortController | null = null;

	return {
		async run( task ) {
			current?.abort();
			const controller = createController();
			current = controller;

			try {
				const result = await task( controller.signal );
				return controller === current ? result : STALE;
			} catch ( error ) {
				if ( controller !== current || isAbortError( error ) ) {
					return STALE;
				}
				throw error;
			} finally {
				if ( controller === current ) {
					current = null;
				}
			}
		},

		abort() {
			current?.abort();
			current = null;
		},

		isPending() {
			return current !== null;
		},
	};
}

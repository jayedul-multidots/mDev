/**
 * Debounce with cancel/flush, used for search-as-you-type.
 */

type TimerHandle = ReturnType< typeof globalThis.setTimeout >;

/** Timer functions (injectable for tests). */
export interface Timers {
	/** Schedules a callback. */
	setTimeout: ( callback: () => void, delay: number ) => TimerHandle;
	/** Cancels a scheduled callback. */
	clearTimeout: ( handle: TimerHandle ) => void;
}

export type Debounced< Args extends unknown[], Result > = ( (
	...args: Args
) => void ) & {
	/** Drop the pending call. */
	cancel: () => void;
	/** Run the pending call now; undefined when none is pending. */
	flush: () => Result | undefined;
	/** Whether a call is pending. */
	isPending: () => boolean;
};

/**
 * Debounce a function.
 *
 * @param fn     Function to debounce.
 * @param wait   Delay in ms.
 * @param timers Timer functions (injectable for tests).
 * @return Debounced function.
 */
export function debounce< Args extends unknown[], Result >(
	fn: ( ...args: Args ) => Result,
	wait: number,
	// Wrapped, not stored as methods: called as `timers.setTimeout()`, the
	// browser's native timers throw "Illegal invocation" (wrong `this`).
	timers: Timers = {
		setTimeout: ( callback, delay ) =>
			globalThis.setTimeout( callback, delay ),
		clearTimeout: ( handle ) => globalThis.clearTimeout( handle ),
	}
): Debounced< Args, Result > {
	let timer: TimerHandle | null = null;
	let pendingCall: ( () => Result ) | null = null;

	const invoke = (): Result | undefined => {
		timer = null;
		return pendingCall?.();
	};

	function debounced( ...args: Args ): void {
		pendingCall = () => fn( ...args );
		if ( timer !== null ) {
			timers.clearTimeout( timer );
		}
		timer = timers.setTimeout( invoke, wait );
	}

	debounced.cancel = (): void => {
		if ( timer !== null ) {
			timers.clearTimeout( timer );
			timer = null;
		}
	};

	debounced.flush = (): Result | undefined => {
		if ( timer === null ) {
			return undefined;
		}
		timers.clearTimeout( timer );
		return invoke();
	};

	debounced.isPending = (): boolean => timer !== null;

	return debounced;
}

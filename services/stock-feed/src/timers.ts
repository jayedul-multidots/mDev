/**
 * Timer functions, injected wherever something is scheduled so that tests
 * can run the callbacks by hand instead of waiting.
 */

export type TimerHandle = ReturnType< typeof setTimeout >;

export interface Timers {
	/** Run `callback` once after `delayMs` milliseconds. */
	setTimer: ( callback: () => void, delayMs: number ) => TimerHandle;
	/** Cancel a timer started by setTimer(). */
	clearTimer: ( handle: TimerHandle ) => void;
}

/** The real timers. */
export const systemTimers: Timers = {
	setTimer: ( callback, delayMs ) => setTimeout( callback, delayMs ),
	clearTimer: ( handle ) => clearTimeout( handle ),
};

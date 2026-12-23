/**
 * Test helpers: an indexing helper that asserts, and fake timers whose
 * callbacks the test runs by hand.
 */

import assert from 'node:assert/strict';

import type { TimerHandle, Timers } from '../src/timers.ts';

/**
 * The item at `index`, failing the test when there is none.
 *
 * @param list  List.
 * @param index Index.
 * @return Item.
 */
export function at< T >( list: readonly T[], index: number ): T {
	const item = list[ index ];
	assert.ok( item !== undefined, `expected an item at index ${ index }` );
	return item;
}

export interface ScheduledTimer {
	readonly handle: TimerHandle;
	readonly callback: () => unknown;
	readonly delayMs: number;
	cleared: boolean;
	ran: boolean;
}

export interface FakeTimers extends Timers {
	/** Every timer ever scheduled, in order. */
	readonly scheduled: ScheduledTimer[];
	/** Timers neither cleared nor run. */
	pending: () => ScheduledTimer[];
	/** Run the first pending timer with this delay; returns its result. */
	runFirst: ( delayMs: number ) => unknown;
}

/**
 * A real, already cleared Timeout: a unique handle that never fires.
 *
 * @return Handle.
 */
function inertHandle(): TimerHandle {
	const handle = setTimeout( () => {}, 0 );
	clearTimeout( handle );
	return handle;
}

/**
 * Fake timers.
 *
 * @return Timers that only record what is scheduled.
 */
export function createFakeTimers(): FakeTimers {
	const scheduled: ScheduledTimer[] = [];
	const pending = (): ScheduledTimer[] =>
		scheduled.filter( ( timer ) => ! timer.cleared && ! timer.ran );

	return {
		scheduled,
		pending,
		setTimer: ( callback, delayMs ) => {
			const handle = inertHandle();
			scheduled.push( {
				handle,
				callback,
				delayMs,
				cleared: false,
				ran: false,
			} );
			return handle;
		},
		clearTimer: ( handle ) => {
			const timer = scheduled.find(
				( entry ) => entry.handle === handle
			);
			if ( timer ) {
				timer.cleared = true;
			}
		},
		runFirst: ( delayMs ) => {
			const timer = pending().find(
				( entry ) => entry.delayMs === delayMs
			);
			assert.ok( timer, `a timer of ${ delayMs } ms is pending` );
			timer.ran = true;
			return timer.callback();
		},
	};
}

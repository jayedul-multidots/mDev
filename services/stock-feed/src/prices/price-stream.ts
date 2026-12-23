/**
 * Price stream: keeps one WebSocket open to the price provider, subscribes
 * to the configured symbols and hands every batch of trades to `onTicks`.
 *
 * - Reconnects with exponential backoff (1 s up to 60 s) after any close.
 * - Treats a connection that stays silent for `staleMs` as dead (no data and
 *   no provider ping) and replaces it.
 * - Never logs the connection URL: it can carry the API key.
 */

import { backoffDelay } from '../backoff.ts';
import { errorMessage, type Logger } from '../logger.ts';
import { systemTimers, type TimerHandle, type Timers } from '../timers.ts';
import type { PriceProvider, Tick } from './types.ts';

/**
 * The part of a WebSocket the stream uses; Node's global WebSocket fits.
 */
export interface PriceSocket extends EventTarget {
	binaryType: string;
	send: ( data: string ) => void;
	close: ( code?: number ) => void;
}

export type PriceSocketConstructor = new ( url: string ) => PriceSocket;

export interface PriceStreamOptions {
	provider: PriceProvider;
	symbols: readonly string[];
	/** Receives each non-empty batch of ticks. */
	onTicks: ( ticks: Tick[] ) => void;
	logger: Logger;
	/** Silence after which the connection is replaced, in ms. */
	staleMs: number;
	WebSocket?: PriceSocketConstructor;
	timers?: Timers;
	/** Jitter source for reconnect delays. */
	random?: () => number;
}

export interface PriceStream {
	/** Open the connection. */
	start: () => void;
	/** Close the connection and stop reconnecting. */
	stop: () => void;
	/** Whether the socket is open and subscribed. */
	isConnected: () => boolean;
}

/**
 * Text of a WebSocket message event (text frames arrive as strings).
 *
 * @param event Message event.
 * @return Text.
 */
function messageText( event: Event ): string {
	const data: unknown = event instanceof MessageEvent ? event.data : '';
	if ( typeof data === 'string' ) {
		return data;
	}
	if ( data instanceof ArrayBuffer ) {
		return Buffer.from( data ).toString( 'utf8' );
	}
	return String( data );
}

/**
 * Close code of a close event (0 when absent).
 *
 * @param event Close event.
 * @return Code.
 */
function closeCode( event: Event ): number {
	return 'code' in event && typeof event.code === 'number' ? event.code : 0;
}

/**
 * Create the stream.
 *
 * @param options           Options.
 * @param options.provider
 * @param options.symbols
 * @param options.onTicks
 * @param options.logger
 * @param options.staleMs
 * @param options.WebSocket
 * @param options.timers
 * @param options.random
 * @return Stream.
 */
export function createPriceStream( {
	provider,
	symbols,
	onTicks,
	logger,
	staleMs,
	WebSocket: WebSocketImpl = globalThis.WebSocket,
	timers = systemTimers,
	random = Math.random,
}: PriceStreamOptions ): PriceStream {
	let socket: PriceSocket | null = null;
	let connected = false;
	let attempt = 0;
	let stopped = false;
	let reconnectTimer: TimerHandle | null = null;
	let staleTimer: TimerHandle | null = null;

	function clearStaleTimer(): void {
		if ( staleTimer !== null ) {
			timers.clearTimer( staleTimer );
			staleTimer = null;
		}
	}

	/**
	 * Drop the current socket (its late events are ignored) and close it.
	 */
	function dropSocket(): void {
		const current = socket;
		socket = null;
		connected = false;
		clearStaleTimer();
		if ( current ) {
			try {
				current.close();
			} catch {
				// Already closed.
			}
		}
	}

	/**
	 * @param reason Why the connection ended.
	 */
	function scheduleReconnect( reason: string ): void {
		if ( stopped || reconnectTimer !== null ) {
			return;
		}
		attempt++;
		const delayMs = backoffDelay( attempt, {
			baseMs: 1000,
			maxMs: 60_000,
			random,
		} );
		logger.warn( 'Price stream disconnected', {
			provider: provider.name,
			reason,
			retry_in_ms: delayMs,
		} );
		reconnectTimer = timers.setTimer( () => {
			reconnectTimer = null;
			connect();
		}, delayMs );
	}

	function armStaleTimer(): void {
		clearStaleTimer();
		staleTimer = timers.setTimer( () => {
			staleTimer = null;
			dropSocket();
			scheduleReconnect( `no message for ${ staleMs } ms` );
		}, staleMs );
	}

	function connect(): void {
		if ( stopped ) {
			return;
		}

		let ws: PriceSocket;
		try {
			ws = new WebSocketImpl( provider.url() );
		} catch ( error ) {
			scheduleReconnect( errorMessage( error ) );
			return;
		}
		ws.binaryType = 'arraybuffer';
		socket = ws;
		armStaleTimer();

		ws.addEventListener( 'open', () => {
			if ( socket !== ws ) {
				return;
			}
			connected = true;
			attempt = 0;
			for ( const message of provider.subscribeMessages( symbols ) ) {
				ws.send( message );
			}
			logger.info( 'Price stream connected', {
				provider: provider.name,
				symbols: symbols.length,
			} );
		} );

		ws.addEventListener( 'message', ( event ) => {
			if ( socket !== ws ) {
				return;
			}
			armStaleTimer();
			const { ticks, error } = provider.parse( messageText( event ) );
			if ( error ) {
				logger.warn( 'Price provider reported an error', {
					provider: provider.name,
					error,
				} );
			}
			if ( ticks.length > 0 ) {
				try {
					onTicks( ticks );
				} catch ( handlerError ) {
					logger.error( 'Tick handler failed', {
						error: errorMessage( handlerError ),
					} );
				}
			}
		} );

		// A close event always follows an error; reconnecting happens there.
		ws.addEventListener( 'error', () => {} );

		ws.addEventListener( 'close', ( event ) => {
			if ( socket !== ws ) {
				return;
			}
			socket = null;
			connected = false;
			clearStaleTimer();
			scheduleReconnect( `closed with code ${ closeCode( event ) }` );
		} );
	}

	return {
		start() {
			stopped = false;
			connect();
		},

		stop() {
			stopped = true;
			if ( reconnectTimer !== null ) {
				timers.clearTimer( reconnectTimer );
				reconnectTimer = null;
			}
			dropSocket();
		},

		isConnected() {
			return connected;
		},
	};
}

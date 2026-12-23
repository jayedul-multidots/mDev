/**
 * Covers src/prices/price-stream.ts: subscribing, delivering ticks,
 * reconnecting with backoff and replacing a silent connection.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { silentLogger } from '../../src/logger.ts';
import { createFinnhubProvider } from '../../src/prices/finnhub.ts';
import {
	createPriceStream,
	type PriceSocket,
	type PriceStream,
} from '../../src/prices/price-stream.ts';
import type { Tick } from '../../src/prices/types.ts';
import { at, createFakeTimers, type FakeTimers } from '../helpers.ts';

/**
 * WebSocket fake: records instances and lets tests fire events.
 */
class FakeWebSocket extends EventTarget implements PriceSocket {
	static instances: FakeWebSocket[] = [];

	readonly url: string;
	readonly sent: string[] = [];
	binaryType = 'blob';
	closed = false;

	/**
	 * @param url Connection URL.
	 */
	constructor( url: string ) {
		super();
		this.url = url;
		FakeWebSocket.instances.push( this );
	}

	send = ( message: string ): void => {
		this.sent.push( message );
	};

	close = (): void => {
		this.closed = true;
	};

	open(): void {
		this.dispatchEvent( new Event( 'open' ) );
	}

	/**
	 * @param data Frame payload (string or ArrayBuffer).
	 */
	receive( data: unknown ): void {
		this.dispatchEvent( new MessageEvent( 'message', { data } ) );
	}

	/**
	 * @param code Close code.
	 */
	serverClose( code = 1006 ): void {
		this.dispatchEvent( Object.assign( new Event( 'close' ), { code } ) );
	}
}

const socketAt = ( index: number ): FakeWebSocket =>
	at( FakeWebSocket.instances, index );

const STALE_MS = 120_000;

describe( 'createPriceStream', () => {
	let timers: FakeTimers;
	let received: Tick[];
	let stream: PriceStream;

	beforeEach( () => {
		FakeWebSocket.instances = [];
		timers = createFakeTimers();
		received = [];
		stream = createPriceStream( {
			provider: createFinnhubProvider( 'secret' ),
			symbols: [ 'AAPL', 'MSFT' ],
			onTicks: ( ticks ) => received.push( ...ticks ),
			logger: silentLogger,
			staleMs: STALE_MS,
			WebSocket: FakeWebSocket,
			timers,
			random: () => 0,
		} );
	} );

	it( 'subscribes to every symbol once open', () => {
		stream.start();
		const socket = socketAt( 0 );
		assert.equal( stream.isConnected(), false );

		socket.open();

		assert.equal( stream.isConnected(), true );
		assert.equal( socket.binaryType, 'arraybuffer' );
		assert.deepEqual( socket.sent, [
			'{"type":"subscribe","symbol":"AAPL"}',
			'{"type":"subscribe","symbol":"MSFT"}',
		] );
	} );

	it( 'hands trades to onTicks', () => {
		stream.start();
		const socket = socketAt( 0 );
		socket.open();

		socket.receive(
			'{"type":"trade","data":[{"s":"AAPL","p":190,"t":1700000000000,"v":5}]}'
		);
		socket.receive( '{"type":"ping"}' );

		assert.deepEqual( received, [
			{
				symbol: 'AAPL',
				price: 190,
				size: 5,
				timestamp: 1_700_000_000_000,
			},
		] );
	} );

	it( 'decodes binary frames', () => {
		stream.start();
		const socket = socketAt( 0 );
		socket.open();

		const bytes = new TextEncoder().encode(
			'{"type":"trade","data":[{"s":"MSFT","p":400,"t":1,"v":1}]}'
		);
		socket.receive( bytes.buffer );

		assert.equal( at( received, 0 ).symbol, 'MSFT' );
	} );

	it( 'reconnects with growing delays after closes, resetting once open', () => {
		stream.start();
		socketAt( 0 ).serverClose();

		// random() = 0: the delay is half the ceiling (1 s, 2 s, 4 s, ...).
		timers.runFirst( 500 );
		assert.equal( FakeWebSocket.instances.length, 2 );
		socketAt( 1 ).serverClose();
		timers.runFirst( 1000 );
		assert.equal( FakeWebSocket.instances.length, 3 );

		socketAt( 2 ).open();
		socketAt( 2 ).serverClose();
		timers.runFirst( 500 );
		assert.equal( FakeWebSocket.instances.length, 4 );
	} );

	it( 'replaces a connection that stays silent', () => {
		stream.start();
		const socket = socketAt( 0 );
		socket.open();

		timers.runFirst( STALE_MS );

		assert.equal( socket.closed, true );
		assert.equal( stream.isConnected(), false );
		timers.runFirst( 500 );
		assert.equal( FakeWebSocket.instances.length, 2 );

		// The dropped socket's late close event changes nothing.
		socket.serverClose();
		assert.equal(
			timers.pending().filter( ( timer ) => timer.delayMs !== STALE_MS )
				.length,
			0
		);
	} );

	it( 'keeps running when onTicks throws', () => {
		const failing = createPriceStream( {
			provider: createFinnhubProvider( 'secret' ),
			symbols: [ 'AAPL' ],
			onTicks: () => {
				throw new Error( 'boom' );
			},
			logger: silentLogger,
			staleMs: STALE_MS,
			WebSocket: FakeWebSocket,
			timers,
		} );
		failing.start();
		const socket = socketAt( 0 );
		socket.open();

		assert.doesNotThrow( () =>
			socket.receive(
				'{"type":"trade","data":[{"s":"AAPL","p":1,"t":1}]}'
			)
		);
		assert.equal( failing.isConnected(), true );
	} );

	it( 'stop() closes the socket and never reconnects', () => {
		stream.start();
		const socket = socketAt( 0 );
		socket.open();

		stream.stop();
		socket.serverClose( 1000 );

		assert.equal( socket.closed, true );
		assert.deepEqual( timers.pending(), [] );
		assert.equal( FakeWebSocket.instances.length, 1 );
	} );
} );

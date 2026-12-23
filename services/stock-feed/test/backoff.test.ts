/**
 * Covers src/backoff.ts and src/logger.ts.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backoffDelay, type BackoffOptions } from '../src/backoff.ts';
import { createLogger, errorMessage, type LogLevel } from '../src/logger.ts';
import { at } from './helpers.ts';

describe( 'errorMessage', () => {
	it( 'appends the causes fetch() hides', () => {
		const error = new TypeError( 'fetch failed', {
			cause: new Error( 'connect ECONNREFUSED 10.0.0.5:80' ),
		} );

		assert.equal(
			errorMessage( error ),
			'fetch failed (connect ECONNREFUSED 10.0.0.5:80)'
		);
	} );

	it( 'lists the attempts of a failed multi-address connection', () => {
		const error = new TypeError( 'fetch failed', {
			cause: new AggregateError(
				[
					new Error( 'connect ETIMEDOUT 45.60.0.144:443' ),
					new Error( 'connect ENETUNREACH 64:ff9b::2d3c:90:443' ),
				],
				''
			),
		} );

		assert.equal(
			errorMessage( error ),
			'fetch failed (connect ETIMEDOUT 45.60.0.144:443; connect ENETUNREACH 64:ff9b::2d3c:90:443)'
		);
	} );

	it( 'handles plain errors and non-errors', () => {
		assert.equal( errorMessage( new Error( 'boom' ) ), 'boom' );
		assert.equal( errorMessage( 'text' ), 'text' );
		assert.equal( errorMessage( undefined ), 'Unknown error' );
	} );
} );

describe( 'backoffDelay', () => {
	it( 'doubles the ceiling per attempt, with jitter in its upper half', () => {
		const low: BackoffOptions = {
			baseMs: 1000,
			maxMs: 60_000,
			random: () => 0,
		};
		const high: BackoffOptions = { ...low, random: () => 0.999_999 };

		assert.equal( backoffDelay( 1, low ), 500 );
		assert.equal( backoffDelay( 2, low ), 1000 );
		assert.equal( backoffDelay( 3, low ), 2000 );
		assert.equal( backoffDelay( 1, high ), 1000 );
		assert.equal( backoffDelay( 3, high ), 4000 );
	} );

	it( 'never exceeds the maximum', () => {
		const options: BackoffOptions = {
			baseMs: 1000,
			maxMs: 60_000,
			random: () => 0.999_999,
		};

		assert.equal( backoffDelay( 50, options ), 60_000 );
	} );
} );

describe( 'createLogger', () => {
	it( 'writes JSON lines at or above the level', () => {
		const lines: Array< { level: LogLevel; line: string } > = [];
		const logger = createLogger( {
			level: 'info',
			write: ( level, line ) => lines.push( { level, line } ),
			now: () => new Date( '2026-01-02T03:04:05.000Z' ),
		} );

		logger.debug( 'hidden' );
		logger.info( 'Synced', { created: 2 } );
		logger.error( 'Failed' );

		assert.equal( lines.length, 2 );
		assert.deepEqual( JSON.parse( at( lines, 0 ).line ), {
			time: '2026-01-02T03:04:05.000Z',
			level: 'info',
			message: 'Synced',
			created: 2,
		} );
		assert.equal( at( lines, 1 ).level, 'error' );
	} );
} );

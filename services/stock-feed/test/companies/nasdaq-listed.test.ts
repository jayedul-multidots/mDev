/**
 * Covers src/companies/nasdaq-listed.ts: parsing the symbol directory,
 * telling company shares from other instruments, and the download.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

import {
	SourceFormatError,
	fetchNasdaqListed,
	isCompanyShare,
	parseNasdaqListed,
	splitSecurityName,
	toCompanies,
} from '../../src/companies/nasdaq-listed.ts';
import { at } from '../helpers.ts';

const fixture = await readFile(
	new URL( '../fixtures/nasdaqlisted.txt', import.meta.url ),
	'utf8'
);

describe( 'parseNasdaqListed', () => {
	it( 'reads every row and the trailer timestamp', () => {
		const { securities, fileCreationTime } = parseNasdaqListed( fixture );

		assert.equal( securities.length, 9 );
		assert.equal( fileCreationTime, '1223202614:01' );
		assert.deepEqual( at( securities, 0 ), {
			symbol: 'AAPL',
			securityName: 'Apple Inc. - Common Stock',
			marketCategory: 'Q',
			testIssue: false,
			financialStatus: 'N',
			roundLotSize: 100,
			etf: false,
		} );
		assert.equal( at( securities, 1 ).etf, true );
		assert.equal( at( securities, 8 ).testIssue, true );
	} );

	it( 'accepts Windows line endings', () => {
		const { securities } = parseNasdaqListed(
			fixture.replace( /\n/g, '\r\n' )
		);

		assert.equal( securities.length, 9 );
		assert.equal( at( securities, 0 ).etf, false );
	} );

	it( 'rejects a download without the trailer (cut short)', () => {
		const truncated = fixture.split( '\n' ).slice( 0, 4 ).join( '\n' );

		assert.throws(
			() => parseNasdaqListed( truncated ),
			SourceFormatError
		);
	} );

	it( 'rejects a file whose columns changed', () => {
		assert.throws(
			() => parseNasdaqListed( 'Ticker|Name\nAAPL|Apple\n' ),
			/lacks the columns: Symbol, Security Name/
		);
	} );

	it( 'rejects an empty file', () => {
		assert.throws( () => parseNasdaqListed( '\n\n' ), SourceFormatError );
	} );

	it( 'skips rows with missing cells', () => {
		const text = fixture.replace(
			'GOOG|Alphabet Inc. - Class C Capital Stock|Q|N|N|100|N|N',
			'GOOG|Alphabet Inc.'
		);

		assert.equal( parseNasdaqListed( text ).securities.length, 8 );
	} );
} );

describe( 'splitSecurityName', () => {
	it( 'splits issuer and instrument at the first " - "', () => {
		assert.deepEqual(
			splitSecurityName( 'Alphabet Inc. - Class A Common Stock' ),
			{ issuer: 'Alphabet Inc.', descriptor: 'Class A Common Stock' }
		);
	} );

	it( 'keeps a name without separator whole', () => {
		assert.deepEqual( splitSecurityName( 'NASDAQ TEST STOCK' ), {
			issuer: 'NASDAQ TEST STOCK',
			descriptor: '',
		} );
	} );
} );

describe( 'isCompanyShare', () => {
	for ( const name of [
		'Apple Inc. - Common Stock',
		'Arm Holdings plc - American Depositary Shares',
		'Example Partners L.P. - Common Units Representing Limited Partnership Interests',
		'ASML Holding N.V. - New York Registry Shares',
		'United Fire Group, Inc - Common Stock',
	] ) {
		it( `keeps "${ name }"`, () => {
			assert.equal( isCompanyShare( name ), true );
		} );
	}

	for ( const name of [
		'ABCD Acquisition Corp - Warrant',
		'ABCD Acquisition Corp - Warrants',
		'ABCD Acquisition Corp - Units',
		'ABCD Acquisition Corp - Rights',
		'Example Bancorp - 6.50% Subordinated Notes due 2030',
		'Example Bank - Depositary Shares Each Representing Preferred Stock',
	] ) {
		it( `drops "${ name }"`, () => {
			assert.equal( isCompanyShare( name ), false );
		} );
	}
} );

describe( 'toCompanies', () => {
	const { securities } = parseNasdaqListed( fixture );

	it( 'keeps live company shares, as WordPress records', () => {
		const companies = toCompanies( securities );

		assert.deepEqual(
			companies.map( ( company ) => company.symbol ),
			[ 'AAPL', 'ASML', 'BIPC', 'GOOG' ]
		);
		assert.deepEqual( at( companies, 0 ), {
			symbol: 'AAPL',
			name: 'Apple Inc.',
			security_name: 'Apple Inc. - Common Stock',
			exchange: 'NASDAQ',
			market_category: 'Q',
			financial_status: 'N',
			round_lot_size: 100,
		} );
		assert.equal( at( companies, 2 ).financial_status, 'D' );
	} );

	it( 'adds ETFs when asked', () => {
		const symbols = toCompanies( securities, { includeEtfs: true } ).map(
			( company ) => company.symbol
		);

		assert.ok( symbols.includes( 'AAPW' ) );
		assert.ok( ! symbols.includes( 'ZXZZT' ) );
	} );
} );

describe( 'fetchNasdaqListed', () => {
	it( 'downloads and parses the file', async () => {
		let requested: { url: string; init?: RequestInit } | undefined;
		const fetch: typeof globalThis.fetch = async ( url, init ) => {
			requested = { url: String( url ), init };
			return new Response( fixture, { status: 200 } );
		};

		const result = await fetchNasdaqListed( {
			url: 'https://example.test/nasdaqlisted.txt',
			timeoutMs: 1000,
			fetch,
		} );

		assert.equal( result.securities.length, 9 );
		assert.ok( requested );
		assert.equal( requested.url, 'https://example.test/nasdaqlisted.txt' );
		assert.ok( requested.init?.signal instanceof AbortSignal );
	} );

	it( 'fails on an HTTP error', async () => {
		const fetch: typeof globalThis.fetch = async () =>
			new Response( 'nope', { status: 503 } );

		await assert.rejects(
			fetchNasdaqListed( {
				url: 'https://example.test/x',
				timeoutMs: 1000,
				fetch,
			} ),
			/HTTP 503/
		);
	} );
} );

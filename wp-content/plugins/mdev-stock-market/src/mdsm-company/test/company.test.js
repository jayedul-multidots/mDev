/**
 * Covers src/mdsm-company/company.js.
 */
import { describe, expect, it, vi } from 'vitest';

import {
	FULL,
	HIDDEN,
	NAME_ONLY,
	companyIdFromValue,
	companyName,
	companyVisibility,
	toCompanyOptions,
} from '../company';

// The real decoder needs a DOM; unit tests run in Node.
vi.mock( '@wordpress/html-entities', () => ( {
	decodeEntities: ( html ) =>
		html.replaceAll( '&#8217;', '’' ).replaceAll( '&amp;', '&' ),
} ) );

describe( 'companyName', () => {
	it( 'uses the raw title when present', () => {
		expect(
			companyName( { title: { raw: 'Acme & Co', rendered: 'x' } } )
		).toBe( 'Acme & Co' );
	} );

	it( 'decodes the rendered title when there is no raw title', () => {
		expect(
			companyName( { title: { rendered: 'Macy&#8217;s &amp; Co' } } )
		).toBe( 'Macy’s & Co' );
	} );

	it( 'trims whitespace', () => {
		expect( companyName( { title: { raw: '  Amazon  ' } } ) ).toBe(
			'Amazon'
		);
	} );

	it( 'falls back for untitled or missing companies', () => {
		expect( companyName( { title: { raw: '   ' } } ) ).toBe( '(no title)' );
		expect( companyName( { title: {} } ) ).toBe( '(no title)' );
		expect( companyName( undefined ) ).toBe( '(no title)' );
	} );
} );

describe( 'toCompanyOptions', () => {
	const amazon = { id: 7, title: { raw: 'Amazon' } };
	const apple = { id: 9, title: { raw: 'Apple' } };

	it( 'maps companies to string values and names, keeping their order', () => {
		expect( toCompanyOptions( [ amazon, apple ] ) ).toEqual( [
			{ value: '7', label: 'Amazon' },
			{ value: '9', label: 'Apple' },
		] );
	} );

	it( 'appends the selected company when the search does not include it', () => {
		expect( toCompanyOptions( [ apple ], amazon ) ).toEqual( [
			{ value: '9', label: 'Apple' },
			{ value: '7', label: 'Amazon' },
		] );
	} );

	it( 'does not list the selected company twice', () => {
		expect( toCompanyOptions( [ amazon, apple ], amazon ) ).toHaveLength(
			2
		);
	} );

	it( 'handles results that are still loading', () => {
		expect( toCompanyOptions( null, undefined ) ).toEqual( [] );
		expect( toCompanyOptions( null, amazon ) ).toEqual( [
			{ value: '7', label: 'Amazon' },
		] );
	} );
} );

describe( 'companyIdFromValue', () => {
	it( 'converts a picker value to a company ID', () => {
		expect( companyIdFromValue( '42' ) ).toBe( 42 );
	} );

	it( 'returns 0 when the selection is cleared or invalid', () => {
		expect( companyIdFromValue( null ) ).toBe( 0 );
		expect( companyIdFromValue( undefined ) ).toBe( 0 );
		expect( companyIdFromValue( '' ) ).toBe( 0 );
		expect( companyIdFromValue( '-3' ) ).toBe( 0 );
		expect( companyIdFromValue( '1.5' ) ).toBe( 0 );
		expect( companyIdFromValue( 'abc' ) ).toBe( 0 );
	} );
} );

describe( 'companyVisibility', () => {
	it( 'shows published companies in full', () => {
		expect(
			companyVisibility( {
				status: 'publish',
				password: '',
				content: { protected: false },
			} )
		).toBe( FULL );
	} );

	it( 'hides companies that are not published', () => {
		[ 'draft', 'pending', 'private', 'future', 'trash' ].forEach(
			( status ) => {
				expect( companyVisibility( { status } ) ).toBe( HIDDEN );
			}
		);
		expect( companyVisibility( undefined ) ).toBe( HIDDEN );
	} );

	it( 'shows only the name of password-protected companies', () => {
		expect(
			companyVisibility( { status: 'publish', password: 'secret' } )
		).toBe( NAME_ONLY );
		expect(
			companyVisibility( {
				status: 'publish',
				content: { protected: true },
			} )
		).toBe( NAME_ONLY );
	} );
} );

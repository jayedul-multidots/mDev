/// <reference types="node" />
/**
 * Covers view.ts (Interactivity API store wiring).
 *
 * Techniques: a module mock replacing `@wordpress/interactivity` (it runs
 * generator actions like the real store and lets each test set the context),
 * fake timers for the search debounce, and a faked browser `window`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import type { GalleryFetch } from '../lib/api';
import type { GalleryContext } from '../lib/gallery-controller';
import { PAGE_URL, card, makeContext, okResponse, pageBody } from './helpers';

type AnyFunction = ( ...args: unknown[] ) => unknown;

const scope = vi.hoisted( () => ( {
	context: null as GalleryContext | null,
} ) );

vi.mock( '@wordpress/interactivity', () => {
	const isIterator = ( value: unknown ): value is Iterator< unknown > =>
		typeof ( value as Iterator< unknown > | undefined )?.next ===
		'function';
	const run = async ( iterator: Iterator< unknown > ) => {
		let step = iterator.next();
		while ( ! step.done ) {
			step = iterator.next( await step.value );
		}
		return step.value;
	};
	return {
		store: (
			_namespace: string,
			definition: { actions: Record< string, AnyFunction > }
		) => {
			Object.entries( definition.actions ).forEach( ( [ name, fn ] ) => {
				definition.actions[ name ] = ( ...args ) => {
					const result = fn( ...args );
					return isIterator( result ) ? run( result ) : result;
				};
			} );
			return definition;
		},
		getContext: () => scope.context,
		withScope: ( fn: AnyFunction ) => {
			const captured = scope.context;
			return ( ...args: unknown[] ) => {
				scope.context = captured;
				return fn( ...args );
			};
		},
		withSyncEvent: ( fn: AnyFunction ) => fn,
	};
} );

const { actions, SEARCH_DEBOUNCE_MS } = await import( '../view' );

let instance = 0;
let fetchMock: Mock< GalleryFetch >;

/**
 * A context with its own prefix, so each test gets fresh per-gallery helpers.
 *
 * @param overrides Overrides.
 * @return Context, also made the current one.
 */
const enterGallery = ( overrides: Partial< GalleryContext > = {} ) => {
	const ctx = makeContext( { prefix: `pg${ ++instance }_`, ...overrides } );
	scope.context = ctx;
	return ctx;
};
const event = ( value = '' ) => ( {
	target: { value },
	preventDefault: vi.fn(),
} );
const flushPromises = () =>
	new Promise( ( resolve ) => setImmediate( resolve ) );
const respondWith = ( body: unknown ) =>
	fetchMock.mockResolvedValue( okResponse( body ) );

beforeEach( () => {
	fetchMock = vi.fn< GalleryFetch >();
	vi.stubGlobal( 'window', {
		fetch: fetchMock,
		location: { href: PAGE_URL },
		history: { state: null, replaceState: vi.fn() },
	} );
	respondWith( pageBody( { page: 1 } ) );
} );

afterEach( () => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
} );

describe( 'post gallery store', () => {
	it( 'debounces typing into one request for the final term', async () => {
		vi.useFakeTimers( { toFake: [ 'setTimeout', 'clearTimeout' ] } );
		enterGallery();

		[ 'r', 'ri', 'river' ].forEach( ( value ) =>
			actions.updateSearch( event( value ) )
		);
		expect( fetchMock ).not.toHaveBeenCalled();

		vi.advanceTimersByTime( SEARCH_DEBOUNCE_MS );
		await flushPromises();

		expect( fetchMock ).toHaveBeenCalledOnce();
		expect(
			new URL( fetchMock.mock.calls[ 0 ][ 0 ] ).searchParams.get(
				'search'
			)
		).toBe( 'river' );
	} );

	it( 'Load more appends instead of following the link', async () => {
		const ctx = enterGallery();
		respondWith( pageBody( { items: [ card( 3 ) ], page: 2 } ) );
		const click = event();

		await actions.loadMore( click );

		expect( click.preventDefault ).toHaveBeenCalledOnce();
		expect( ctx.items.map( ( item ) => item.id ) ).toEqual( [ 1, 2, 3 ] );
	} );

	it( 'Load more is ignored while a request is running', async () => {
		enterGallery( { isLoading: true } );

		await actions.loadMore( event() );

		expect( fetchMock ).not.toHaveBeenCalled();
	} );
} );

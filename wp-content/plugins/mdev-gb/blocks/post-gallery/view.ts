/**
 * Front-end store for mdev-gb/post-gallery (Interactivity API).
 *
 * Thin glue: state transitions live in lib/gallery-controller.ts. Each gallery
 * on the page has its own context, request runner and search debounce.
 */
import {
	store,
	getContext,
	withScope,
	withSyncEvent,
} from '@wordpress/interactivity';

import { debounce, type Debounced } from './lib/debounce';
import { createLatestRequest, type LatestRequest } from './lib/latest-request';
import {
	loadGallery,
	type GalleryContext,
	type GalleryDeps,
} from './lib/gallery-controller';

export const STORE = 'mdev-gb/post-gallery';
export const SEARCH_DEBOUNCE_MS = 300;

interface GalleryInstance {
	/** Request runner. */
	request: LatestRequest;
	/** Debounced refresh. */
	search: Debounced< [], unknown >;
}

/** The part of an input or change event the actions read. */
interface ValueEvent {
	target: Pick< HTMLInputElement, 'value' >;
}

/** A generator action: the Interactivity API awaits each yielded promise. */
type AsyncAction = Generator< Promise< unknown >, void, unknown >;

const instances = new Map< string, GalleryInstance >();

/**
 * Per-gallery helpers, created lazily inside the gallery's scope.
 *
 * @param ctx Gallery context.
 * @return Instance.
 */
function instanceFor( ctx: GalleryContext ): GalleryInstance {
	let instance = instances.get( ctx.prefix );
	if ( ! instance ) {
		instance = {
			request: createLatestRequest(),
			// withScope keeps getContext() working when the timer fires later.
			search: debounce(
				withScope( () => actions.refresh() ),
				SEARCH_DEBOUNCE_MS
			),
		};
		instances.set( ctx.prefix, instance );
	}
	return instance;
}

/**
 * Browser dependencies for the controller.
 *
 * @param instance Gallery instance.
 * @return Dependencies.
 */
function depsFor( instance: GalleryInstance ): GalleryDeps {
	return {
		request: instance.request,
		fetchImpl: ( url, init ) => window.fetch( url, init ),
		location: window.location,
		history: window.history,
	};
}

/**
 * withSyncEvent() keeping the action's signature: its declared return type
 * is a bare `Function`, which would drop the action from the store's type.
 * At runtime it returns the action itself, flagged as synchronous.
 *
 * @param action Action that uses the event synchronously.
 * @return The same action.
 */
function syncEventAction< Args extends unknown[], Result >(
	action: ( ...args: Args ) => Result
): ( ...args: Args ) => Result {
	return withSyncEvent( action ) as ( ...args: Args ) => Result;
}

const { actions } = store( STORE, {
	actions: {
		/**
		 * Search input: update immediately, fetch after typing pauses.
		 *
		 * @param event Input event.
		 */
		updateSearch( event: ValueEvent ): void {
			const ctx = getContext< GalleryContext >();
			ctx.search = event.target.value;
			instanceFor( ctx ).search();
		},

		/**
		 * Sort change: fetch right away.
		 *
		 * @param event Change event.
		 */
		*updateSort( event: ValueEvent ): AsyncAction {
			const ctx = getContext< GalleryContext >();
			ctx.sort = event.target.value;
			instanceFor( ctx ).search.cancel();
			yield actions.refresh();
		},

		/** Form submit (Enter / Apply): fetch now instead of reloading the page. */
		submit: syncEventAction( function* (
			event: Pick< Event, 'preventDefault' >
		): AsyncAction {
			event.preventDefault();
			const ctx = getContext< GalleryContext >();
			instanceFor( ctx ).search.cancel();
			yield actions.refresh();
		} ),

		/** "Load more": append the next page instead of following the link. */
		loadMore: syncEventAction( function* (
			event: Pick< Event, 'preventDefault' >
		): AsyncAction {
			event.preventDefault();
			const ctx = getContext< GalleryContext >();
			if ( ctx.isLoading || ! ctx.hasMore ) {
				return;
			}
			const instance = instanceFor( ctx );
			yield loadGallery(
				ctx,
				{ page: ctx.page + 1, append: true },
				depsFor( instance )
			);
		} ),

		/** Retry the request that failed. */
		*retry(): AsyncAction {
			const ctx = getContext< GalleryContext >();
			const { page, append } = ctx.retry ?? { page: 1, append: false };
			yield loadGallery(
				ctx,
				{ page, append, force: true },
				depsFor( instanceFor( ctx ) )
			);
		},

		/** Load the first page for the current search and sort. */
		*refresh(): AsyncAction {
			const ctx = getContext< GalleryContext >();
			yield loadGallery(
				ctx,
				{ page: 1, append: false },
				depsFor( instanceFor( ctx ) )
			);
		},
	},
} );

export { actions };

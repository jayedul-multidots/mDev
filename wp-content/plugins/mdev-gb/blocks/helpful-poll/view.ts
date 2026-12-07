/**
 * Front-end store for mdev-gb/helpful-poll (Interactivity API).
 *
 * Thin glue: state transitions live in lib/poll-controller.ts.
 */
import { store, getContext, getElement } from '@wordpress/interactivity';

import {
	castVote,
	restoreVote,
	type PollContext,
	type VoteOutcome,
} from './lib/poll-controller';
import type { Vote } from './lib/vote-client';
import { getStorage } from './lib/vote-storage';

export const STORE = 'mdev-gb/helpful-poll';

/**
 * Vote action for one answer.
 *
 * @param vote "yes" or "no".
 * @return Generator action.
 */
function voteAction( vote: Vote ) {
	return function* (): Generator< Promise< VoteOutcome >, void, unknown > {
		const ctx = getContext< PollContext >();
		// Read the element while in scope; the buttons are hidden once the
		// vote is recorded, so focus moves to the thanks message.
		const root = getElement().ref?.closest( `[data-wp-interactive]` );

		yield castVote( ctx, vote, {
			fetchImpl: ( url, init ) => window.fetch( url, init ),
			storage: getStorage( window ),
			onRecorded: () =>
				root
					?.querySelector< HTMLElement >(
						'.wp-block-mdev-gb-helpful-poll__thanks'
					)
					?.focus(),
		} );
	};
}

const { actions } = store( STORE, {
	actions: {
		voteYes: voteAction( 'yes' ),
		voteNo: voteAction( 'no' ),
	},
	callbacks: {
		/** Show the thanks state if this browser already voted. */
		restore() {
			restoreVote( getContext< PollContext >(), getStorage( window ) );
		},
	},
} );

export { actions };

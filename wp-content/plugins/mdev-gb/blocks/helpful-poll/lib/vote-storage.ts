/**
 * Remembers in localStorage which posts this browser has voted on, so each
 * visitor counts once per post. Storage can be missing or throw (privacy
 * modes, disabled storage, quota); voting then still works, it just is not
 * remembered across page loads.
 */
import { isVote, type Vote } from './vote-client';

export const KEY_PREFIX = 'mdev-gb/helpful-poll:';

/** The part of the Storage API used here. */
export type VoteStorage = Pick< Storage, 'getItem' | 'setItem' >;

/**
 * Storage key for a post.
 *
 * @param postId Post ID.
 * @return Key.
 */
export function storageKey( postId: number ): string {
	return `${ KEY_PREFIX }${ postId }`;
}

/**
 * The browser's localStorage, or null when it is unavailable (merely
 * reading `window.localStorage` throws when storage is blocked).
 *
 * @param win Window.
 * @return Storage.
 */
export function getStorage(
	win: Pick< Window, 'localStorage' >
): Storage | null {
	try {
		return win.localStorage ?? null;
	} catch {
		return null;
	}
}

/**
 * The vote stored for a post.
 *
 * @param storage Storage.
 * @param postId  Post ID.
 * @return "yes", "no", or null when not voted (or unreadable).
 */
export function readVote(
	storage: VoteStorage | null,
	postId: number
): Vote | null {
	try {
		const value = storage?.getItem( storageKey( postId ) ) ?? null;
		return isVote( value ) ? value : null;
	} catch {
		return null;
	}
}

/**
 * Remember a vote.
 *
 * @param storage Storage.
 * @param postId  Post ID.
 * @param vote    "yes" or "no"; checked again at runtime.
 * @return Whether it was stored.
 */
export function saveVote(
	storage: VoteStorage | null,
	postId: number,
	vote: Vote
): boolean {
	if ( ! storage || ! isVote( vote ) ) {
		return false;
	}
	try {
		storage.setItem( storageKey( postId ), vote );
		return true;
	} catch {
		return false;
	}
}

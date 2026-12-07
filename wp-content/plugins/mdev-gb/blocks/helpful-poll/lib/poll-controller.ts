/**
 * State transitions for mdev-gb/helpful-poll, free of the Interactivity API
 * so they can be unit tested with a plain context object.
 */
import { submitVote, type Vote, type VoteFetch } from './vote-client';
import { readVote, saveVote, type VoteStorage } from './vote-storage';

/** Poll context, as PollView::build() renders it. */
export interface PollContext {
	postId: number;
	endpoint: string;
	hasVoted: boolean;
	isSubmitting: boolean;
	message: string;
	error: string;
	thanks: string;
	errorMessage: string;
}

/** Browser dependencies of castVote(). */
export interface PollDeps {
	fetchImpl: VoteFetch;
	storage: VoteStorage | null;
	/** Called after a recorded vote (e.g. move focus). */
	onRecorded?: () => void;
}

export type VoteOutcome = 'ok' | 'skipped' | 'error';

/**
 * Show the "thanks" state.
 *
 * @param ctx Poll context.
 */
function markVoted( ctx: PollContext ): void {
	ctx.hasVoted = true;
	ctx.isSubmitting = false;
	ctx.error = '';
	ctx.message = ctx.thanks;
}

/**
 * On load: if this browser already voted on the post, show the thanks state.
 *
 * @param ctx     Poll context.
 * @param storage Storage.
 * @return Whether a previous vote was found.
 */
export function restoreVote(
	ctx: PollContext,
	storage: VoteStorage | null
): boolean {
	if ( readVote( storage, ctx.postId ) === null ) {
		return false;
	}
	markVoted( ctx );
	return true;
}

/**
 * Record a vote: once per browser and post, ignoring clicks while a request
 * is in flight. The vote is remembered only after the server accepted it,
 * so a failed request can be retried.
 *
 * @param ctx             Poll context.
 * @param vote            "yes" or "no".
 * @param deps            Browser dependencies.
 * @param deps.fetchImpl  fetch implementation.
 * @param deps.storage    Storage.
 * @param deps.onRecorded Called after a recorded vote (e.g. move focus).
 * @return Outcome.
 */
export async function castVote(
	ctx: PollContext,
	vote: Vote,
	{ fetchImpl, storage, onRecorded = () => {} }: PollDeps
): Promise< VoteOutcome > {
	if ( ctx.hasVoted || ctx.isSubmitting ) {
		return 'skipped';
	}
	// Voted in another tab since this page loaded.
	if ( restoreVote( ctx, storage ) ) {
		return 'skipped';
	}

	ctx.isSubmitting = true;
	ctx.error = '';

	try {
		await submitVote( ctx.endpoint, vote, fetchImpl );
	} catch {
		ctx.isSubmitting = false;
		ctx.error = ctx.errorMessage;
		return 'error';
	}

	saveVote( storage, ctx.postId, vote );
	markVoted( ctx );
	onRecorded();
	return 'ok';
}

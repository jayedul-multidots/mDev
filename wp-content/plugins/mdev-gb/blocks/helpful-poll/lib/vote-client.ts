/**
 * REST client for POST mdev-gb/v1/helpful-poll/<id>.
 */

/** Allowed votes. Keep in sync with src/HelpfulPoll/Vote.php. */
export const VOTES = Object.freeze( [ 'yes', 'no' ] as const );

export type Vote = ( typeof VOTES )[ number ];

/** The part of the Fetch API the client uses (injectable for tests). */
export type VoteFetch = (
	url: string,
	init: RequestInit
) => Promise< Pick< Response, 'ok' | 'status' > >;

/**
 * Whether a value is an allowed vote.
 *
 * @param value Value.
 * @return True for "yes" or "no".
 */
export function isVote( value: unknown ): value is Vote {
	return ( VOTES as readonly unknown[] ).includes( value );
}

/**
 * Error for failed vote requests.
 */
export class VoteRequestError extends Error {
	/** HTTP status, 0 for network errors. */
	readonly status: number;

	/**
	 * @param message Message (for logs; never shown to visitors).
	 * @param status  HTTP status, 0 for network errors.
	 */
	constructor( message: string, status = 0 ) {
		super( message );
		this.name = 'VoteRequestError';
		this.status = status;
	}
}

/**
 * Send one vote.
 *
 * Sent without cookies: the endpoint is anonymous, and a logged-in visitor's
 * cookies without a REST nonce would only make WordPress treat them as
 * logged out anyway.
 *
 * @param  endpoint  Vote endpoint URL from the server.
 * @param  vote      "yes" or "no"; checked again at runtime.
 * @param  fetchImpl fetch implementation.
 * @return Resolves once the vote is recorded.
 * @throws {VoteRequestError} On invalid input, network failure or a non-2xx response.
 */
export async function submitVote(
	endpoint: string,
	vote: Vote,
	fetchImpl: VoteFetch
): Promise< void > {
	if ( ! isVote( vote ) ) {
		throw new VoteRequestError( `Invalid vote "${ String( vote ) }".` );
	}

	let response;
	try {
		response = await fetchImpl( endpoint, {
			method: 'POST',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
			body: JSON.stringify( { vote } ),
			credentials: 'omit',
		} );
	} catch ( error ) {
		throw new VoteRequestError(
			`Vote request failed: ${
				error instanceof Error ? error.message : String( error )
			}`
		);
	}

	if ( ! response.ok ) {
		throw new VoteRequestError(
			`Vote request failed with HTTP ${ response.status }.`,
			response.status
		);
	}
}

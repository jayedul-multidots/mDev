<?php
/**
 * Stock feed authentication.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM\Rest;

use WP_Error;
use WP_REST_Request;

/**
 * Authorizes requests from the stock feed service: the request must carry
 * the shared secret MDSM_FEED_TOKEN in the X-MDSM-Feed-Token header.
 *
 * This is server-to-server traffic without a WordPress user or browser
 * session, so cookie nonces (a CSRF defence) and user capabilities do not
 * apply; the secret is the authorization. It is compared in constant time,
 * never logged or echoed, and a missing or short secret disables the route.
 *
 * @since 0.2.0
 */
final class FeedAuthenticator {

	/**
	 * Request header carrying the secret.
	 *
	 * @since 0.2.0
	 */
	public const HEADER = 'X-MDSM-Feed-Token';

	/**
	 * Shortest accepted secret (e.g. `openssl rand -hex 32` gives 64).
	 *
	 * @since 0.2.0
	 */
	public const MIN_TOKEN_LENGTH = 32;

	/**
	 * Create the authenticator.
	 *
	 * @since 0.2.0
	 *
	 * @param string $token The shared secret ('' when not configured).
	 */
	public function __construct(
		private readonly string $token,
	) {
	}

	/**
	 * Authenticator for the configured secret: the MDSM_FEED_TOKEN constant,
	 * which wp-config defines from the environment (docker/wordpress/
	 * wp-config-mdev.php). The secret never lives in code.
	 *
	 * @since 0.2.0
	 *
	 * @return self
	 */
	public static function from_config(): self {
		$token = defined( 'MDSM_FEED_TOKEN' ) ? constant( 'MDSM_FEED_TOKEN' ) : '';

		return new self( is_string( $token ) ? $token : '' );
	}

	/**
	 * REST permission callback.
	 *
	 * @since 0.2.0
	 *
	 * @param WP_REST_Request $request Request.
	 * @return true|WP_Error True when the secret matches; a 503 error when no
	 *                       usable secret is configured; a 401 error otherwise.
	 *
	 * @phpstan-param WP_REST_Request<array<string, mixed>> $request
	 */
	public function authorize( WP_REST_Request $request ): bool|WP_Error {
		if ( strlen( $this->token ) < self::MIN_TOKEN_LENGTH ) {
			return new WP_Error(
				'mdsm_feed_not_configured',
				__( 'The stock feed token is not configured on this site.', 'mdev-stock-market' ),
				[ 'status' => 503 ]
			);
		}

		// Compared as received: sanitizing could alter it, and it is never stored or printed.
		$provided = $request->get_header( self::HEADER );
		if ( ! is_string( $provided ) || ! hash_equals( $this->token, $provided ) ) {
			return new WP_Error(
				'mdsm_feed_unauthorized',
				__( 'The stock feed token is missing or wrong.', 'mdev-stock-market' ),
				[ 'status' => 401 ]
			);
		}

		return true;
	}
}

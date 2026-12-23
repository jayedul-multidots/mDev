<?php
/**
 * Covers MDSM\Rest\FeedAuthenticator.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Rest;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Rest\FeedAuthenticator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use WP_Error;
use WP_REST_Request;

/**
 * Only a request carrying the configured secret is authorized; without a
 * usable configured secret, the route is closed to everyone.
 */
final class FeedAuthenticatorTest extends TestCase {

	private const TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

	/**
	 * Set up Brain Monkey.
	 */
	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\stubTranslationFunctions();
	}

	/**
	 * Tear down Brain Monkey.
	 */
	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * Request with an optional token header.
	 *
	 * @param string|null $token Header value, or null for no header.
	 * @return WP_REST_Request<array<string, mixed>>
	 */
	private static function request( ?string $token ): WP_REST_Request {
		$request = new WP_REST_Request( 'POST', '/mdsm/v1/companies/sync' );
		if ( null !== $token ) {
			$request->set_header( 'X-MDSM-Feed-Token', $token );
		}
		return $request;
	}

	/**
	 * The right token is authorized.
	 */
	public function test_authorizes_matching_token(): void {
		self::assertTrue( ( new FeedAuthenticator( self::TOKEN ) )->authorize( self::request( self::TOKEN ) ) );
	}

	/**
	 * A missing, wrong or near-miss token is a 401.
	 *
	 * @param string|null $token Header value.
	 */
	#[DataProvider( 'bad_tokens' )]
	public function test_rejects_bad_token( ?string $token ): void {
		$result = ( new FeedAuthenticator( self::TOKEN ) )->authorize( self::request( $token ) );

		self::assertInstanceOf( WP_Error::class, $result );
		self::assertSame( 'mdsm_feed_unauthorized', $result->get_error_code() );
		self::assertSame( [ 'status' => 401 ], $result->get_error_data() );
	}

	/**
	 * Bad tokens.
	 *
	 * @return array<string, array{string|null}>
	 */
	public static function bad_tokens(): array {
		return [
			'missing'       => [ null ],
			'empty'         => [ '' ],
			'wrong'         => [ str_repeat( 'x', 64 ) ],
			'prefix'        => [ substr( self::TOKEN, 0, 32 ) ],
			'with padding'  => [ ' ' . self::TOKEN ],
			'upper-cased'   => [ strtoupper( self::TOKEN ) ],
			'token + extra' => [ self::TOKEN . 'a' ],
		];
	}

	/**
	 * With no or a too-short configured secret, every request is a 503,
	 * even one sending that same weak value.
	 *
	 * @param string $configured Configured secret.
	 */
	#[DataProvider( 'weak_configurations' )]
	public function test_closed_without_usable_secret( string $configured ): void {
		$result = ( new FeedAuthenticator( $configured ) )->authorize( self::request( $configured ) );

		self::assertInstanceOf( WP_Error::class, $result );
		self::assertSame( 'mdsm_feed_not_configured', $result->get_error_code() );
		self::assertSame( [ 'status' => 503 ], $result->get_error_data() );
	}

	/**
	 * Unusable configured secrets.
	 *
	 * @return array<string, array{string}>
	 */
	public static function weak_configurations(): array {
		return [
			'empty'    => [ '' ],
			'31 chars' => [ str_repeat( 'a', 31 ) ],
		];
	}

	/**
	 * from_config() reads the MDSM_FEED_TOKEN constant; undefined (as here)
	 * means not configured.
	 */
	public function test_from_config_without_constant_is_closed(): void {
		self::assertFalse( defined( 'MDSM_FEED_TOKEN' ) );

		$result = FeedAuthenticator::from_config()->authorize( self::request( '' ) );

		self::assertInstanceOf( WP_Error::class, $result );
		self::assertSame( 'mdsm_feed_not_configured', $result->get_error_code() );
	}
}

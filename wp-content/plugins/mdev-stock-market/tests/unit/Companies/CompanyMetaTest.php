<?php
/**
 * Covers MDSM\Companies\CompanyMeta.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Companies;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Companies\CompanyMeta;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\TestCase;

/**
 * Every synced value is registered as single, typed, sanitized company meta
 * that the REST API shows but no user can edit.
 */
final class CompanyMetaTest extends TestCase {

	use MockeryPHPUnitIntegration;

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
	 * KEYS lists exactly the defined keys, all prefixed.
	 */
	public function test_keys_match_definitions(): void {
		self::assertSame( CompanyMeta::KEYS, array_keys( ( new CompanyMeta() )->definitions() ) );

		foreach ( CompanyMeta::KEYS as $key ) {
			self::assertStringStartsWith( 'mdsm_', $key );
		}
	}

	/**
	 * Each key is registered on the company post type with REST exposure,
	 * a sanitizer matching its type and the read-only auth callback.
	 */
	public function test_registers_every_key(): void {
		$meta       = new CompanyMeta();
		$registered = [];

		Functions\expect( 'register_post_meta' )
			->times( count( CompanyMeta::KEYS ) )
			->andReturnUsing(
				static function ( string $post_type, string $key, array $args ) use ( &$registered ): bool {
					$registered[ $key ] = [ $post_type, $args ];
					return true;
				}
			);

		$meta->register();

		self::assertSame( CompanyMeta::KEYS, array_keys( $registered ) );

		[ $post_type, $symbol ] = $registered[ CompanyMeta::SYMBOL ];
		self::assertSame( 'mdsm-company', $post_type );
		self::assertSame( 'string', $symbol['type'] );
		self::assertTrue( $symbol['single'] );
		self::assertTrue( $symbol['show_in_rest'] );
		self::assertSame( '', $symbol['default'] );
		self::assertSame( 'sanitize_text_field', $symbol['sanitize_callback'] );
		self::assertSame( [ $meta, 'can_edit' ], $symbol['auth_callback'] );

		$lot_size = $registered[ CompanyMeta::ROUND_LOT_SIZE ][1];
		self::assertSame( 'integer', $lot_size['type'] );
		self::assertSame( 0, $lot_size['default'] );
		self::assertSame( 'absint', $lot_size['sanitize_callback'] );
	}

	/**
	 * Nobody may edit synced meta through the REST API or the editor.
	 */
	public function test_meta_is_read_only_for_users(): void {
		self::assertFalse( ( new CompanyMeta() )->can_edit() );
	}
}

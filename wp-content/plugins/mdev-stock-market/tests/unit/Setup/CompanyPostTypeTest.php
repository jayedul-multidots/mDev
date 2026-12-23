<?php
/**
 * Covers MDSM\Setup\CompanyPostType.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit\Setup;

use Brain\Monkey;
use Brain\Monkey\Functions;
use MDSM\Setup\CompanyPostType;
use Mockery;
use Mockery\Adapter\Phpunit\MockeryPHPUnitIntegration;
use PHPUnit\Framework\TestCase;

/**
 * The company post type is public, searchable, archived at /companies/ and
 * holds a title and description; activation and deactivation refresh rewrite
 * rules without writing .htaccess.
 */
final class CompanyPostTypeTest extends TestCase {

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
	 * The key is valid for register_post_type(): at most 20 characters of
	 * lowercase letters, digits, dashes and underscores.
	 */
	public function test_post_type_key_is_valid(): void {
		self::assertSame( 'mdsm-company', CompanyPostType::POST_TYPE );
		self::assertMatchesRegularExpression( '/^[a-z0-9_-]{1,20}$/', CompanyPostType::POST_TYPE );
	}

	/**
	 * Companies are public, appear in site search and have an archive.
	 */
	public function test_registers_public_searchable_post_type_with_archive(): void {
		$args = $this->registered_args();

		self::assertTrue( $args['public'] );
		self::assertFalse( $args['exclude_from_search'] );
		self::assertTrue( $args['has_archive'] );
		self::assertTrue( $args['show_in_rest'] );
	}

	/**
	 * A company holds a title, a description (the post content) and custom
	 * fields, so its synced meta shows in the REST API.
	 */
	public function test_supports_title_description_and_custom_fields(): void {
		self::assertSame( [ 'title', 'editor', 'custom-fields' ], $this->registered_args()['supports'] );
	}

	/**
	 * Archive and single URLs live under /companies/, not the post type key.
	 */
	public function test_urls_use_companies_slug(): void {
		self::assertSame(
			[
				'slug'       => 'companies',
				'with_front' => false,
			],
			$this->registered_args()['rewrite']
		);
	}

	/**
	 * The post type is labelled "mDev Company"; the admin menu inherits that
	 * label because no separate menu_name is set.
	 */
	public function test_labels(): void {
		$labels = $this->registered_args()['labels'];

		self::assertIsArray( $labels );
		self::assertSame( 'mDev Company', $labels['name'] );
		self::assertArrayNotHasKey( 'menu_name', $labels );
		self::assertSame( 'Company', $labels['singular_name'] );
		self::assertSame( 'Search Companies', $labels['search_items'] );
		self::assertSame( 'Company Archives', $labels['archives'] );
	}

	/**
	 * Activation registers the post type before a soft rewrite flush, so the
	 * new rules include it and .htaccess is left alone.
	 */
	public function test_activate_registers_then_soft_flushes(): void {
		$calls = [];

		Functions\expect( 'register_post_type' )
			->once()
			->andReturnUsing(
				static function ( string $post_type ) use ( &$calls ): void {
					$calls[] = 'register:' . $post_type;
				}
			);
		Functions\expect( 'flush_rewrite_rules' )
			->once()
			->with( false )
			->andReturnUsing(
				static function () use ( &$calls ): void {
					$calls[] = 'flush';
				}
			);

		( new CompanyPostType() )->activate();

		self::assertSame( [ 'register:mdsm-company', 'flush' ], $calls );
	}

	/**
	 * Deactivation unregisters the post type before a soft rewrite flush, so
	 * its rules are dropped.
	 */
	public function test_deactivate_unregisters_then_soft_flushes(): void {
		$calls = [];

		Functions\expect( 'unregister_post_type' )
			->once()
			->andReturnUsing(
				static function ( string $post_type ) use ( &$calls ): bool {
					$calls[] = 'unregister:' . $post_type;
					return true;
				}
			);
		Functions\expect( 'flush_rewrite_rules' )
			->once()
			->with( false )
			->andReturnUsing(
				static function () use ( &$calls ): void {
					$calls[] = 'flush';
				}
			);

		( new CompanyPostType() )->deactivate();

		self::assertSame( [ 'unregister:mdsm-company', 'flush' ], $calls );
	}

	/**
	 * Run register() and return the arguments passed to register_post_type().
	 *
	 * @return array<string, mixed>
	 */
	private function registered_args(): array {
		$captured = null;

		Functions\expect( 'register_post_type' )
			->once()
			->with( CompanyPostType::POST_TYPE, Mockery::type( 'array' ) )
			->andReturnUsing(
				static function ( string $post_type, array $args ) use ( &$captured ): void {
					$captured = $args;
				}
			);

		( new CompanyPostType() )->register();

		self::assertIsArray( $captured );

		return $captured;
	}
}

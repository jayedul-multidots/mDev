<?php
/**
 * Covers the PSR-4 autoload map in mdev-stock-market/composer.json.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

namespace MDSM\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * MDSM\ maps to classes/, and every src/<block-dir>/classes/ directory maps
 * to MDSM\<BlockDirInPascalCase>\ (and nothing else does).
 */
final class ComposerAutoloadTest extends TestCase {

	/**
	 * Absolute path to the plugin directory.
	 */
	private const PLUGIN_DIR = __DIR__ . '/../..';

	/**
	 * Root namespace prefix of the plugin.
	 */
	private const ROOT_PREFIX = 'MDSM\\';

	/**
	 * The root namespace loads from the plugin's classes/ directory.
	 */
	public function test_root_namespace_maps_to_classes_directory(): void {
		self::assertSame( 'classes/', $this->psr4()[ self::ROOT_PREFIX ] ?? null );
		self::assertDirectoryExists( self::PLUGIN_DIR . '/classes' );
	}

	/**
	 * Each block classes/ directory has exactly one matching entry, and no
	 * entry points at a block without one.
	 */
	public function test_block_classes_directories_and_psr4_entries_match(): void {
		$dirs = glob( self::PLUGIN_DIR . '/src/*/classes', GLOB_ONLYDIR );
		self::assertIsArray( $dirs );

		$expected = [];
		foreach ( $dirs as $dir ) {
			$block = basename( dirname( $dir ) );

			$expected[ self::ROOT_PREFIX . self::namespace_segment( $block ) . '\\' ] = 'src/' . $block . '/classes/';
		}

		$actual = $this->psr4();
		unset( $actual[ self::ROOT_PREFIX ] );

		ksort( $expected );
		ksort( $actual );

		self::assertSame(
			$expected,
			$actual,
			'Every src/<block-dir>/classes/ needs "MDSM\\\\<BlockDirInPascalCase>\\\\": "src/<block-dir>/classes/" in composer.json autoload.psr-4, then `composer dump-autoload`.'
		);
	}

	/**
	 * Block directory names convert to valid namespace segments.
	 */
	public function test_namespace_segment_is_pascal_case(): void {
		self::assertSame( 'MdsmCompany', self::namespace_segment( 'mdsm-company' ) );
		self::assertSame( 'MdsmCompanyList', self::namespace_segment( 'mdsm-company-list' ) );
		self::assertSame( 'Chart', self::namespace_segment( 'chart' ) );
	}

	/**
	 * The autoload.psr-4 map from the plugin's composer.json.
	 *
	 * @return array<string, string>
	 */
	private function psr4(): array {
		$json = file_get_contents( self::PLUGIN_DIR . '/composer.json' );
		self::assertIsString( $json );

		$composer = json_decode( $json, true, 512, JSON_THROW_ON_ERROR );
		self::assertIsArray( $composer );

		return $composer['autoload']['psr-4'] ?? [];
	}

	/**
	 * Namespace segment for a block directory: mdsm-company -> MdsmCompany.
	 *
	 * @param string $block_dir Block directory name under src/.
	 * @return string
	 */
	private static function namespace_segment( string $block_dir ): string {
		return str_replace( '-', '', ucwords( $block_dir, '-' ) );
	}
}

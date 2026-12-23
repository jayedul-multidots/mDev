<?php
/**
 * Covers the plugin's Composer layout: a single composer.json.
 *
 * @package Mdev\Gb\Tests
 */

declare( strict_types=1 );

namespace Mdev\Gb\Tests\Unit;

use PHPUnit\Framework\TestCase;
use RecursiveCallbackFilterIterator;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/**
 * The plugin has exactly one composer.json, at its root: blocks and tool
 * folders never get their own. Runtime autoloading goes in its autoload map,
 * development tools in its require-dev.
 */
final class ComposerLayoutTest extends TestCase {

	/**
	 * Absolute path to the plugin directory.
	 */
	private const PLUGIN_DIR = __DIR__ . '/../..';

	/**
	 * Directories that hold installed or generated files, not plugin code.
	 */
	private const SKIPPED_DIRS = [ '.git', 'build', 'node_modules', 'vendor' ];

	/**
	 * The only composer.json is the plugin's own.
	 */
	public function test_plugin_has_a_single_composer_json(): void {
		$root  = (string) realpath( self::PLUGIN_DIR );
		$found = [];

		$files = new RecursiveIteratorIterator(
			new RecursiveCallbackFilterIterator(
				new RecursiveDirectoryIterator( $root, RecursiveDirectoryIterator::SKIP_DOTS ),
				static fn ( SplFileInfo $file ): bool => ! ( $file->isDir() && in_array( $file->getFilename(), self::SKIPPED_DIRS, true ) )
			)
		);

		foreach ( $files as $file ) {
			if ( $file instanceof SplFileInfo && 'composer.json' === $file->getFilename() ) {
				$found[] = substr( $file->getPathname(), strlen( $root ) + 1 );
			}
		}

		self::assertSame(
			[ 'composer.json' ],
			$found,
			'Use the plugin root composer.json only: add autoload entries to its autoload map and tools to its require-dev.'
		);
	}
}

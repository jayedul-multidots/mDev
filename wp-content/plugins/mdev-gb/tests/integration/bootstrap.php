<?php
/**
 * PHPUnit bootstrap for integration tests: a real WordPress (core test suite,
 * via wp-phpunit) on a separate test database, with the mdev-gb plugin
 * loaded. Run with `make test-integration`.
 *
 * Unit tests (tests/bootstrap.php) mock WordPress instead; these check that
 * the code works with the real thing (WP_Query, REST server, Interactivity
 * API rendering, ...).
 *
 * Tooling (PHPUnit 9, wp-phpunit) comes from the plugin's vendor/, like the
 * unit tests' (composer.json require-dev).
 *
 * @package Mdev\Gb\Tests
 */

$mdev_vendor = dirname( __DIR__, 2 ) . '/vendor';

if ( ! is_readable( $mdev_vendor . '/autoload.php' ) ) {
	fwrite( STDERR, "Integration tests: vendor/ is missing, run `make composer-install`.\n" );
	exit( 1 );
}

require_once $mdev_vendor . '/autoload.php';

putenv( 'WP_PHPUNIT__TESTS_CONFIG=' . __DIR__ . '/wp-tests-config.php' );

$mdev_tests_dir = (string) ( getenv( 'WP_TESTS_DIR' ) ?: $mdev_vendor . '/wp-phpunit/wp-phpunit' );

require_once $mdev_tests_dir . '/includes/functions.php';

// Load the plugin like WordPress would, before the theme and `init`.
tests_add_filter(
	'muplugins_loaded',
	static function (): void {
		// PHPUnit has already loaded vendor/autoload.php from the directory the
		// suite runs from; the plugin loads it again from WP_PLUGIN_DIR. In the
		// container the plugin is mounted at two paths (/app/... and
		// /var/www/html/...), and the same file reached by two paths would be
		// loaded twice (fatal "Cannot declare class ComposerAutoloaderInit...").
		if ( realpath( WP_PLUGIN_DIR . '/mdev-gb' ) !== realpath( dirname( __DIR__, 2 ) ) ) {
			fwrite( STDERR, 'Integration tests: run them from ' . WP_PLUGIN_DIR . "/mdev-gb (`make test-integration` does).\n" );
			exit( 1 );
		}

		require WP_PLUGIN_DIR . '/mdev-gb/mdev-gb.php';
	}
);

require $mdev_tests_dir . '/includes/bootstrap.php';

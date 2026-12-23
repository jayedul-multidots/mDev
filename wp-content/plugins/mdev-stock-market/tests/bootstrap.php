<?php
/**
 * PHPUnit bootstrap for the mdev-stock-market unit tests (no WordPress
 * install required; Brain Monkey mocks WordPress functions).
 *
 * Tools and the plugin's classes load from the plugin's own autoloader
 * (vendor/, from composer.json), the same one WordPress uses.
 *
 * @package MDSM\Tests
 */

declare( strict_types=1 );

$mdsm_autoload = dirname( __DIR__ ) . '/vendor/autoload.php';

if ( ! is_readable( $mdsm_autoload ) ) {
	fwrite( STDERR, "Unit tests: vendor/autoload.php is missing, run `composer install` in the plugin directory.\n" );
	exit( 1 );
}

require_once $mdsm_autoload;
unset( $mdsm_autoload );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', '/tmp/wordpress/' );
}

require_once __DIR__ . '/stubs/wordpress-classes.php';
require_once __DIR__ . '/Support/InMemoryCompanyStore.php';

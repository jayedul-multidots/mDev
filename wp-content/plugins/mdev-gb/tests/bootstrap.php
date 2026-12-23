<?php
/**
 * PHPUnit bootstrap for unit tests (no WordPress install required).
 *
 * Brain Monkey mocks WordPress functions so business logic is tested in
 * isolation. Constants the plugin expects from WordPress are defined here.
 *
 * Tools, test classes (autoload-dev) and the plugin's classes load from the
 * plugin's own autoloader (vendor/, from composer.json), the same one
 * WordPress uses.
 *
 * @package Mdev\Gb\Tests
 */

$mdev_autoload = dirname( __DIR__ ) . '/vendor/autoload.php';

if ( ! is_readable( $mdev_autoload ) ) {
	fwrite( STDERR, "Unit tests: vendor/autoload.php is missing, run `composer install` in the plugin directory.\n" );
	exit( 1 );
}

require_once $mdev_autoload;
unset( $mdev_autoload );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', '/tmp/wordpress/' );
}
if ( ! defined( 'MINUTE_IN_SECONDS' ) ) {
	define( 'MINUTE_IN_SECONDS', 60 );
}

require_once __DIR__ . '/stubs/wordpress-classes.php';

<?php
/**
 * Plugin Name: mDev Stock Market
 * Description: A block to demonstrate system development skill by displaying and managing stock market data.
 * Version: 0.2.0
 * Author: mDev JK
 * Text Domain: mdev-stock-market
 *
 * Classes are autoloaded by Composer (PSR-4, see composer.json):
 *   MDSM\Foo                  -> classes/Foo.php
 *   MDSM\MdsmCompany\Foo      -> src/mdsm-company/classes/Foo.php
 * A block's namespace is its directory name in PascalCase. Composer tries the
 * longest matching prefix first, so a block's own classes/ directory is
 * checked before the root classes/ directory. After adding a block with
 * classes, add its entry to composer.json and run `composer dump-autoload`
 * in this directory.
 *
 * @package MDSM
 */

declare( strict_types=1 );

namespace MDSM;

use MDSM\Companies\CompanyImporter;
use MDSM\Companies\CompanyMeta;
use MDSM\Companies\CompanyRepository;
use MDSM\Rest\CompanySyncController;
use MDSM\Rest\FeedAuthenticator;
use MDSM\Setup\CompanyPostType;

defined( 'ABSPATH' ) || exit;

/**
 * Show an admin notice when the Composer autoloader has not been generated.
 *
 * @since 0.1.0
 *
 * @return void
 */
function missing_autoloader_notice(): void {
	printf(
		'<div class="notice notice-error"><p>%s</p></div>',
		esc_html__( 'mDev Stock Market: the Composer autoloader is missing. Run `composer dump-autoload` in the plugin directory.', 'mdev-stock-market' )
	);
}

$mdsm_autoload = __DIR__ . '/vendor/autoload.php';

if ( ! is_readable( $mdsm_autoload ) ) {
	add_action( 'admin_notices', __NAMESPACE__ . '\\missing_autoloader_notice' );
	return;
}

require_once $mdsm_autoload;

$mdsm_company_post_type = new CompanyPostType();

add_action( 'init', [ $mdsm_company_post_type, 'register' ] );
register_activation_hook( __FILE__, [ $mdsm_company_post_type, 'activate' ] );
register_deactivation_hook( __FILE__, [ $mdsm_company_post_type, 'deactivate' ] );

// Company data synced by the stock feed service (services/stock-feed).
add_action( 'init', [ new CompanyMeta(), 'register' ] );

$mdsm_company_sync = new CompanySyncController(
	FeedAuthenticator::from_config(),
	new CompanyImporter( new CompanyRepository() ),
	static fn (): int => time()
);
add_action( 'rest_api_init', [ $mdsm_company_sync, 'register_routes' ] );

add_action(
	'init',
	static function (): void {
		$block_files = glob( __DIR__ . '/build/*/block.json' );
		if ( false === $block_files ) {
			return;
		}

		foreach ( $block_files as $block_json ) {
			register_block_type( dirname( $block_json ) );
		}
	}
);

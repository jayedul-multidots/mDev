<?php
/**
 * Plugin Name: mDev Stock Market
 * Description: A block to demonstrate system development skill by displaying and managing stock market data.
 * Version: 0.1.0
 * Author: mDev JK
 * Text Domain: mdev-stock-market
 */

defined( 'ABSPATH' ) || exit;

add_action( 'init', function () {
    $blocks = glob( __DIR__ . '/build/*/block.json' ) ?: array();
    foreach ( $blocks as $file ) {
        register_block_type( dirname( $file ) );
    }
} );
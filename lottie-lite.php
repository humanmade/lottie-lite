<?php
/**
 * Plugin Name: Lottie Lite
 * Description: Extends image blocks with support for Lottie Animations.
 * Version: Pull Request #35 - Render Lottie animations sharply on high-DPI screens and after zoom
 * Author: Human Made Limited
 * Author URI: https://humanmade.com
 * License: GPL-2.0+
 * License URI: http://www.gnu.org/licenses/gpl-2.0.txt
 * Text Domain: lottie-lite
 */

namespace LottieLite;

use WP_HTML_Tag_Processor;

/**
 * Gets the URL of the self-hosted dotLottie WASM file.
 *
 * Returning an empty string from the `lottie_lite_wasm_url` filter keeps dotLottie's default CDN URL.
 */
function get_wasm_url() : string {
	$asset = require __DIR__ . '/build/dotlottie-player.asset.php';
	$url = add_query_arg( 'ver', $asset['version'], plugins_url( 'build/dotlottie-player.wasm', __FILE__ ) );
	$url = apply_filters( 'lottie_lite_wasm_url', $url );

	return is_string( $url ) ? $url : '';
}

/**
 * Adds an inline script before the handle that tells it where to load the WASM file from.
 */
function add_wasm_url( string $handle ) : void {
	wp_add_inline_script(
		$handle,
		sprintf( 'window.lottieLiteWasmUrl = %s;', wp_json_encode( get_wasm_url() ) ),
		'before'
	);
}

add_action( 'enqueue_block_editor_assets', function() : void {
	$asset = require __DIR__ . '/build/editor.asset.php';
	wp_enqueue_script(
		'lottie-lite-admin',
		plugins_url( 'build/editor.js', __FILE__ ),
		$asset['dependencies'],
		$asset['version']
	);
	wp_enqueue_style(
		'lottie-lite-admin',
		plugins_url( 'build/editor.css', __FILE__ ),
		[],
		$asset['version']
	);
	add_wasm_url( 'lottie-lite-admin' );
} );

add_action( 'wp_enqueue_media', function() : void {
	$asset = require __DIR__ . '/build/media-view.asset.php';
	wp_enqueue_script(
		'lottie-lite-media-view',
		plugins_url( 'build/media-view.js', __FILE__ ),
		array_merge( [ 'media-views' ], $asset['dependencies'] ),
		$asset['version'],
	);
	add_wasm_url( 'lottie-lite-media-view' );
} );

add_action( 'wp_enqueue_scripts', function() : void {
	$asset = require __DIR__ . '/build/lottie.asset.php';
	wp_register_script(
		'lottie-lite',
		plugins_url( 'build/lottie.js', __FILE__ ),
		$asset['dependencies'],
		$asset['version'],
		[
			'strategy' => 'async',
			'in_footer' => true,
		]
	);
	add_wasm_url( 'lottie-lite' );
} );

add_action( 'init', function () {
	$asset = require __DIR__ . '/build/lottie.asset.php';
	wp_register_style(
		'lottie-lite',
		plugins_url( 'build/lottie.css', __FILE__ ),
		[],
		$asset['version']
	);
	wp_enqueue_block_style(
		'core/image',
		[
			'handle' => 'lottie-lite',
		]
	);
	wp_enqueue_block_style(
		'core/cover',
		[
			'handle' => 'lottie-lite',
		]
	);
	wp_enqueue_block_style(
		'core/media-text',
		[
			'handle' => 'lottie-lite',
		]
	);
} );

/**
 * Filters the content of a single block.
 *
 * @param string $block_content The block content.
 * @param array $block The parsed block.
 * @return string The block content.
 */
add_filter( 'render_block', static function( string $block_content, array $block ) : string {
	if ( empty( $block['attrs']['lottie'] ) || empty( $block['attrs']['lottie']['breakpoints'] ) ) {
		return $block_content;
	}

	// Only enqueue if we have a lottie file.
	wp_enqueue_script( 'lottie-lite' );

	usort( $block['attrs']['lottie']['breakpoints'], function ( $a, $b ) {
		return $a['minWidth'] <=> $b['minWidth'];
	} );

	foreach ( $block['attrs']['lottie']['breakpoints'] as $i => $breakpoint ) {
		$metadata = wp_get_attachment_metadata( $breakpoint['file'] );
		if ( isset( $metadata['width'] ) && $metadata['height'] ) {
			$block['attrs']['lottie']['breakpoints'][ $i ]['width'] = $metadata['width'];
			$block['attrs']['lottie']['breakpoints'][ $i ]['height'] = $metadata['height'];
		}
	}

	$data = wp_parse_args( $block['attrs']['lottie'], [
		'id' => 'lottie-' . wp_generate_uuid4(),
	] );

	$block = new WP_HTML_Tag_Processor( $block_content );
	if ( $block->next_tag() ) {
		$block->set_attribute( 'data-lottie', wp_json_encode( $data ) );
		if ( empty( $data['overlay'] ) ) {
			$block->add_class( 'lottie-img-hidden' );
		}
	}

	return (string) $block;
}, 10, 2 );

/**
 * Adds .lottie file extension to the list of allowed file types in WordPress.
 *
 * @param array $mime_types List of allowed mime types.
 * @return array Updated list of allowed mime types.
 */
add_filter( 'upload_mimes', function( $mime_types ) {
	$mime_types['json'] = 'application/json'; // This is needed to allow uploading the file type.
	$mime_types['lottie'] = 'application/zip';
	return $mime_types;
} );
add_filter( 'mime_types', function( $mime_types ) {
	$mime_types['json'] = 'application/json';
	$mime_types['lottie'] = 'application/zip';
	return $mime_types;
} );
add_filter( 'ext2type', function( $types ) {
	$types['archive'][] = 'lottie';
	$types['code'][] = 'json';
	return $types;
} );

/**
 * Accepts .json uploads that fileinfo detects as text/plain.
 *
 * Core only accepts a text/plain detection for a few text types, so it rejects these uploads otherwise.
 *
 * @param array         $data      Values for the extension, mime type, and corrected filename.
 * @param string        $file      Full path to the file.
 * @param string        $filename  The name of the file.
 * @param string[]|null $mimes     Array of mime types keyed by their file extension regex, or null.
 * @param string|false  $real_mime The type fileinfo detected, or false if it could not be determined.
 * @return array Values for the extension, mime type, and corrected filename.
 */
add_filter( 'wp_check_filetype_and_ext', function( $data, $file, $filename, $mimes, $real_mime ) {
	if ( ! empty( $data['type'] ) || $real_mime !== 'text/plain' ) {
		return $data;
	}

	$filetype = wp_check_filetype( $filename, $mimes );

	if (
		strtolower( (string) $filetype['ext'] ) !== 'json'
		|| $filetype['type'] !== 'application/json'
		|| ! in_array( $filetype['type'], get_allowed_mime_types(), true )
	) {
		return $data;
	}

	$data['ext'] = $filetype['ext'];
	$data['type'] = $filetype['type'];

	return $data;
}, PHP_INT_MIN, 5 );

/**
 * Filters the attachment data prepared for JavaScript.
 *
 * @param array       $response   Array of prepared attachment data. See {@see wp_prepare_attachment_for_js()}.
 * @param \WP_Post    $attachment Attachment object.
 * @param array|false $meta       Array of attachment meta data, or false if there is none.
 * @return array Array of prepared attachment data. See {@see wp_prepare_attachment_for_js()}.
 */
add_filter( 'wp_prepare_attachment_for_js', function( array $response, \WP_Post $attachment, $meta ) : array {
	$ext = pathinfo( $response['url'], PATHINFO_EXTENSION );

	if ( $ext === 'lottie' ) {
		$response['isLottie'] = true;
	}

	if ( ! empty( $meta['isLottie'] ) ) {
		$response['isLottie'] = true;
	}

	return $response;
}, 10, 3 );

/**
 * Filters the generated attachment meta data.
 *
 * @param array  $metadata      An array of attachment meta data.
 * @param int    $attachment_id Current attachment ID.
 * @return array An array of attachment meta data.
 */
add_filter( 'wp_generate_attachment_metadata', function( array $metadata, int $attachment_id ) : array {
	$file = get_attached_file( $attachment_id );
	$ext = pathinfo( $file, PATHINFO_EXTENSION );

	if ( $ext === 'json' ) {
		$json_content = file_get_contents( $file );
		$json_data = json_decode( $json_content );

		if ( is_object( $json_data ) && property_exists( $json_data, 'v' ) && property_exists( $json_data, 'w' ) && property_exists( $json_data, 'h' ) && property_exists( $json_data, 'fr' ) ) {
			$metadata['isLottie'] = true;
			$metadata['width'] = absint( $json_data->w );
			$metadata['height'] = absint( $json_data->h );
		}

		// Store JSON attachments as application/json, whatever type the upload reported.
		wp_update_post( [
			'ID' => $attachment_id,
			'post_mime_type' => 'application/json',
		] );
	}

	if ( $ext === 'lottie' ) {
		$metadata['isLottie'] = true;
	}

	return $metadata;
}, 10, 3  );

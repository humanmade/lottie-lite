<?php
/**
 * Plugin Name: Lottie Lite
 * Description: Extends image blocks with support for Lottie Animations.
 * Version: Pull Request #49 - Add a Lottie Animation block and a Lottie-only media picker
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
	wp_enqueue_block_style(
		'lottie-lite/animation',
		[
			'handle' => 'lottie-lite',
		]
	);
} );

add_action( 'init', function () {
	register_block_type( __DIR__ . '/build/animation', [
		'render_callback' => __NAMESPACE__ . '\\render_animation_block',
	] );
} );

/**
 * Renders the standalone animation block as an empty wrapper that the frontend script fills.
 *
 * @param array $attributes The block attributes.
 * @return string The block markup, or an empty string if there is no animation.
 */
function render_animation_block( array $attributes ) : string {
	$breakpoints = array_filter(
		(array) ( $attributes['lottie']['breakpoints'] ?? [] ),
		function ( $breakpoint ) : bool {
			return is_array( $breakpoint ) && ! empty( $breakpoint['src'] );
		}
	);

	if ( ! $breakpoints ) {
		return '';
	}

	usort( $breakpoints, function ( $a, $b ) {
		return ( $a['minWidth'] ?? 0 ) <=> ( $b['minWidth'] ?? 0 );
	} );

	$extra = [];
	$file_id = (int) ( $breakpoints[0]['file'] ?? 0 );
	$metadata = $file_id > 0 ? wp_get_attachment_metadata( $file_id ) : [];

	if (
		isset( $metadata['width'], $metadata['height'] )
		&& is_numeric( $metadata['width'] )
		&& is_numeric( $metadata['height'] )
		&& $metadata['width'] > 0
		&& $metadata['height'] > 0
	) {
		$extra['style'] = sprintf(
			'--lottie-lite-aspect-ratio:%d / %d;',
			(int) $metadata['width'],
			(int) $metadata['height']
		);
	}

	$alt = trim( (string) ( $attributes['alt'] ?? '' ) );

	if ( $alt !== '' ) {
		$extra['role'] = 'img';
		$extra['aria-label'] = $alt;
	} else {
		$extra['aria-hidden'] = 'true';
	}

	return sprintf( '<div %s></div>', get_block_wrapper_attributes( $extra ) );
}

/**
 * Filters the content of a single block.
 *
 * @param string $block_content The block content.
 * @param array $block The parsed block.
 * @return string The block content.
 */
add_filter( 'render_block', static function( string $block_content, array $block ) : string {
	$has_image = $block['blockName'] !== 'lottie-lite/animation';

	if ( empty( $block['attrs']['lottie'] ) || empty( $block['attrs']['lottie']['breakpoints'] ) ) {
		return $block_content;
	}

	// Skip breakpoints that have no animation.
	$block['attrs']['lottie']['breakpoints'] = array_values( array_filter(
		(array) $block['attrs']['lottie']['breakpoints'],
		function ( $breakpoint ) : bool {
			return is_array( $breakpoint ) && ! empty( $breakpoint['src'] );
		}
	) );

	if ( ! $block['attrs']['lottie']['breakpoints'] ) {
		return $block_content;
	}

	// Only enqueue if we have a lottie file.
	wp_enqueue_script( 'lottie-lite' );

	usort( $block['attrs']['lottie']['breakpoints'], function ( $a, $b ) {
		return ( $a['minWidth'] ?? 0 ) <=> ( $b['minWidth'] ?? 0 );
	} );

	foreach ( $block['attrs']['lottie']['breakpoints'] as $i => $breakpoint ) {
		if ( (int) ( $breakpoint['file'] ?? 0 ) <= 0 ) {
			continue;
		}
		$metadata = wp_get_attachment_metadata( (int) $breakpoint['file'] );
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
		if ( $has_image && empty( $data['overlay'] ) ) {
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
 * Reads the width and height of the animation inside a .lottie (dotLottie) file.
 *
 * The file is a ZIP archive. The default animation is found through the manifest, or failing that the first animation in the archive is used.
 *
 * @param string $file Full path to the .lottie file.
 * @return int[]|null The width and height, or null if they can't be read.
 */
function get_dotlottie_size( string $file ) : ?array {
	if ( ! class_exists( 'ZipArchive' ) ) {
		return null;
	}

	$zip = new \ZipArchive();

	try {
		if ( $zip->open( $file ) !== true ) {
			return null;
		}

		try {
			$animation = read_zip_json( $zip, get_dotlottie_animation_path( $zip ) );
		} finally {
			$zip->close();
		}
	} catch ( \Throwable $e ) {
		return null;
	}

	if ( ! is_object( $animation ) || ! isset( $animation->w, $animation->h ) ) {
		return null;
	}

	$size = [];

	foreach ( [ $animation->w, $animation->h ] as $value ) {
		$value = is_numeric( $value ) ? (float) $value : 0;

		if ( ! ( $value >= 1 && $value <= 100000 ) ) {
			return null;
		}

		$size[] = (int) round( $value );
	}

	return $size;
}

/**
 * Finds the path of the default animation in an open dotLottie archive.
 *
 * @param \ZipArchive $zip Open archive.
 * @return string|null Path inside the archive, or null if there is no animation.
 */
function get_dotlottie_animation_path( \ZipArchive $zip ) : ?string {
	$manifest = read_zip_json( $zip, 'manifest.json' );
	$ids = [];

	if ( is_object( $manifest ) ) {
		// dotLottie v2 and v1 name the default animation; otherwise take the first one listed.
		$ids[] = $manifest->initial->animation ?? null;
		$ids[] = $manifest->activeAnimationId ?? null;

		if ( is_array( $manifest->animations ?? null ) && is_object( $manifest->animations[0] ?? null ) ) {
			$ids[] = $manifest->animations[0]->id ?? null;
		}
	}

	foreach ( $ids as $id ) {
		if ( ! is_string( $id ) || $id === '' || strpos( $id, "\0" ) !== false ) {
			continue;
		}

		foreach ( [ "a/{$id}.json", "animations/{$id}.json" ] as $path ) {
			if ( $zip->locateName( $path ) !== false ) {
				return $path;
			}
		}
	}

	for ( $i = 0; $i < $zip->numFiles; $i++ ) {
		$path = $zip->getNameIndex( $i );

		if ( is_string( $path ) && preg_match( '#^(animations|a)/[^/]+\.json$#', $path ) ) {
			return $path;
		}
	}

	return null;
}

/**
 * Decodes a JSON file from an open archive, if it is no larger than 2 MB.
 *
 * @param \ZipArchive $zip  Open archive.
 * @param string|null $path Path inside the archive.
 * @return mixed The decoded JSON, or null.
 */
function read_zip_json( \ZipArchive $zip, ?string $path ) {
	if ( $path === null ) {
		return null;
	}

	$stat = $zip->statName( $path );

	if ( ! is_array( $stat ) || $stat['size'] < 1 || $stat['size'] > 2 * MB_IN_BYTES ) {
		return null;
	}

	// A corrupt entry raises a warning on some PHP versions; it is treated as unreadable.
	$content = @$zip->getFromName( $path, $stat['size'] ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged

	return is_string( $content ) ? json_decode( $content ) : null;
}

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

		$size = get_dotlottie_size( $file );

		if ( $size ) {
			$metadata['width'] = $size[0];
			$metadata['height'] = $size[1];
		}
	}

	return $metadata;
}, 10, 3  );

const LOTTIE_QUERY_TYPE = 'video/lottie+json';

/**
 * Limits media library queries for the Lottie type to Lottie files.
 *
 * @param array $query Query args for the attachments request.
 * @return array Query args for the attachments request.
 */
add_filter( 'ajax_query_attachments_args', function( array $query ) : array {
	$types = $query['post_mime_type'] ?? [];

	if ( is_string( $types ) ) {
		$types = explode( ',', $types );
	}

	$types = array_map( 'trim', array_map( 'strval', (array) $types ) );

	if ( ! in_array( LOTTIE_QUERY_TYPE, $types, true ) ) {
		return $query;
	}

	$query['post_mime_type'] = [ 'application/json', 'application/zip' ];

	$lottie_query = [
		'relation' => 'OR',
		[
			'key' => '_wp_attachment_metadata',
			'value' => '"isLottie";b:1;',
			'compare' => 'LIKE',
		],
		[
			'key' => '_wp_attached_file',
			'value' => '\\.lottie$',
			'compare' => 'REGEXP',
		],
	];

	$query['meta_query'] = empty( $query['meta_query'] )
		? $lottie_query
		: [
			'relation' => 'AND',
			$query['meta_query'],
			$lottie_query,
		];

	return $query;
} );

/**
 * Media types for Lottie pickers and uploads.
 *
 * `.json` files are stored as application/json and `.lottie` files as application/zip.
 * `video/lottie+json` matches no stored file: the server sees it in the media library query and limits the results to Lottie animations.
 */
export const LOTTIE_ALLOWED_TYPES = [
	'application/json',
	'application/zip',
	'video/lottie+json',
];

/**
 * File input filter for Lottie uploads.
 */
export const LOTTIE_ACCEPT = '.json,.lottie,application/json';

/**
 * Draws at the screen's full pixel density and redraws when the canvas size changes.
 *
 * @return {Object} DotLottie render config.
 */
export function getRenderConfig() {
	return {
		autoResize: true,
		devicePixelRatio: window.devicePixelRatio || 1,
	};
}

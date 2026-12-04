import { useEffect, useRef } from '@wordpress/element';
import { DotLottie } from '@lottiefiles/dotlottie-web';

import { getRenderConfig } from './render-config';

/**
 * Pauses the player on a frame, clamped to the animation's range. Does nothing
 * when `frame` is not a number.
 *
 * @param {Object} player DotLottie instance that has loaded.
 * @param {number} frame  Frame index, 0-based.
 */
function showFrame( player, frame ) {
	if ( typeof frame !== 'number' ) {
		return;
	}

	player.setFrame( Math.min( Math.max( 0, frame ), player.totalFrames - 1 ) );
	player.pause();
}

/**
 * Plays a Lottie animation on a canvas appended to a container element.
 *
 * The canvas is created in the window running this script, so the player can
 * draw to it even when the container is inside the editor iframe.
 *
 * @param {Object}   args
 * @param {string}   args.src    Animation URL.
 * @param {string}   args.fit    'contain' or 'cover'.
 * @param {boolean}  args.bounce Play forwards then backwards.
 * @param {number}   args.frame  Frame to hold still instead of playing, clamped to the animation's range.
 * @param {Object}   args.style  Inline styles for the canvas.
 * @param {Function} args.onLoad Called with the player once the animation has loaded.
 * @return {Object} Ref to attach to the container element.
 */
export function useDotLottie( {
	src,
	fit,
	bounce,
	frame,
	style,
	onLoad,
} = {} ) {
	const containerRef = useRef( null );
	const playerRef = useRef( null );
	const frameRef = useRef( frame );
	frameRef.current = frame;
	const isStill = typeof frame === 'number';
	const onLoadRef = useRef( onLoad );
	onLoadRef.current = onLoad;
	const styleRef = useRef( style );
	styleRef.current = style;

	useEffect( () => {
		const container = containerRef.current;

		if ( ! container || ! src ) {
			return undefined;
		}

		const canvas = document.createElement( 'canvas' );
		Object.assign( canvas.style, styleRef.current );
		container.appendChild( canvas );

		const player = new DotLottie( {
			canvas,
			src,
			autoplay: ! isStill,
			loop: true,
			mode: bounce ? 'bounce' : 'forward',
			renderConfig: { ...getRenderConfig(), freezeOnOffscreen: false },
			...( fit === 'cover'
				? { layout: { fit: 'cover', align: [ 0.5, 0.5 ] } }
				: {} ),
		} );

		playerRef.current = player;

		const handleLoad = () => {
			showFrame( player, frameRef.current );
			onLoadRef.current?.( player );
		};
		player.addEventListener( 'load', handleLoad );

		return () => {
			player.removeEventListener( 'load', handleLoad );
			playerRef.current = null;
			player.destroy();
			canvas.remove();
		};
	}, [ src, fit, bounce, isStill ] );

	useEffect( () => {
		if ( playerRef.current?.isLoaded ) {
			showFrame( playerRef.current, frame );
		}
	}, [ frame ] );

	return containerRef;
}

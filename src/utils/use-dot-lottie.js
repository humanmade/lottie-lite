import { useEffect, useRef } from '@wordpress/element';
import { DotLottie } from '@lottiefiles/dotlottie-web';

import { getRenderConfig } from './render-config';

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
 * @param {Object}   args.style  Inline styles for the canvas.
 * @param {Function} args.onLoad Called with the player once the animation has loaded.
 * @return {Object} Ref to attach to the container element.
 */
export function useDotLottie( { src, fit, bounce, style, onLoad } = {} ) {
	const containerRef = useRef( null );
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
			autoplay: true,
			loop: true,
			mode: bounce ? 'bounce' : 'forward',
			renderConfig: { ...getRenderConfig(), freezeOnOffscreen: false },
			...( fit === 'cover'
				? { layout: { fit: 'cover', align: [ 0.5, 0.5 ] } }
				: {} ),
		} );

		const handleLoad = () => onLoadRef.current?.( player );
		player.addEventListener( 'load', handleLoad );

		return () => {
			player.removeEventListener( 'load', handleLoad );
			player.destroy();
			canvas.remove();
		};
	}, [ src, fit, bounce ] );

	return containerRef;
}

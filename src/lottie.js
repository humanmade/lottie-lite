/* global IntersectionObserver, ResizeObserver, requestAnimationFrame */

import './utils/wasm';
import { DotLottie } from '@lottiefiles/dotlottie-web';

import './lottie.css';

/**
 * Draws at the screen's full pixel density and redraws when the canvas size changes.
 *
 * @return {Object} DotLottie render config.
 */
function getRenderConfig() {
	return {
		autoResize: true,
		devicePixelRatio: window.devicePixelRatio || 1,
	};
}

/**
 * Redraws the player when the pixel density changes, for example on browser zoom
 * or when the window moves to another screen.
 *
 * @param {Function} getPlayer Returns the current DotLottie instance.
 */
function redrawOnPixelRatioChange( getPlayer ) {
	window
		.matchMedia( `(resolution: ${ window.devicePixelRatio }dppx)` )
		.addEventListener(
			'change',
			() => {
				const player = getPlayer();
				if ( player?.isLoaded ) {
					player.setRenderConfig( getRenderConfig() );
					player.resize();
				}
				redrawOnPixelRatioChange( getPlayer );
			},
			{ once: true }
		);
}

document.querySelectorAll( '[data-lottie]' ).forEach( ( lottie ) => {
	const img = lottie.querySelector( 'img' );

	if ( ! img ) {
		return;
	}

	const config = JSON.parse( lottie.dataset.lottie );

	// Accessibility: Detect prefers-reduced-motion
	const prefersReducedMotion = window.matchMedia(
		'(prefers-reduced-motion: reduce)'
	).matches;
	// Option: config.reducedMotionFallback: 'no-change' | 'show-first-frame' | 'show-last-frame' | 'hide'
	// Default: 'hide' (for backward compatibility)
	const fallback = config.reducedMotionFallback || 'hide';

	const stillFrame =
		prefersReducedMotion &&
		( fallback === 'show-first-frame' || fallback === 'show-last-frame' );

	if ( prefersReducedMotion ) {
		if ( fallback === 'hide' ) {
			// Show static image, do not initialize animation
			lottie.classList.remove( 'lottie-img-hidden' );
			return;
		}
	}

	// Create canvas.
	const canvas = document.createElement( 'canvas' );
	canvas.id = config.id;

	const isLazy = img.loading === 'lazy';

	// Check if this is a cover block
	const isCoverBlock = lottie.classList.contains( 'wp-block-cover' );

	if ( isCoverBlock ) {
		// Keep the canvas below the overlay and inner container.
		img.after( canvas );
	} else {
		// Append - ensure if a link is used the canvas is inside to pick up clickable area.
		img.parentElement.appendChild( canvas );
	}

	// Hide image if not overlaying.
	if ( ! config.overlay ) {
		lottie.classList.add( 'lottie-img-hidden' );
	}

	// Styling hook for the still frame shown under reduced motion.
	if ( stillFrame ) {
		lottie.classList.add( 'lottie-lite-reduced-motion-container' );
	}

	const playerConfig = {
		mode: 'forward',
		autoplay: ! stillFrame && ( ! config.trigger || config.trigger === '' ),
		loop: false,
	};

	if ( ! stillFrame && config?.trigger !== 'hover' ) {
		playerConfig.loop = config?.loop ?? true;
	}

	if ( ! stillFrame && config?.bounce ) {
		playerConfig.mode = 'bounce';
	}

	let current = {};
	let dotLottie;
	let loaded = false;
	let started = false;

	// Sizes and positions the canvas to cover the image, relative to the canvas's containing block.
	function placeCanvas() {
		const parent = canvas.offsetParent;

		if ( ! parent ) {
			return;
		}

		const imgBox = img.getBoundingClientRect();
		const parentBox = parent.getBoundingClientRect();

		canvas.style.left = `${
			imgBox.left - parentBox.left - parent.clientLeft
		}px`;
		canvas.style.top = `${
			imgBox.top - parentBox.top - parent.clientTop
		}px`;
		canvas.style.width = `${ imgBox.width }px`;
		canvas.style.height = `${ imgBox.height }px`;
	}

	if ( ! isCoverBlock ) {
		const resizeObserver = new ResizeObserver( placeCanvas );
		resizeObserver.observe( img );
		resizeObserver.observe( lottie );
	}

	// Only animate when in view.
	const observer = new IntersectionObserver(
		( entries ) => {
			entries.forEach( ( entry ) => {
				if ( entry.isIntersecting ) {
					if ( ! loaded && isLazy ) {
						loaded = true;
						setAnimation();
					}

					if (
						! stillFrame &&
						! config.trigger &&
						! started &&
						dotLottie
					) {
						started = true;
						if ( dotLottie.isLoaded ) {
							dotLottie.play();
						} else {
							dotLottie.addEventListener( 'load', () => {
								dotLottie.play();
							} );
						}
					}

					if ( dotLottie ) {
						dotLottie.unfreeze();
					}
				} else if ( dotLottie ) {
					dotLottie.freeze();
				}
			} );
		},
		{
			threshold: [ 0, 1 ],
		}
	);

	observer.observe( lottie );

	function removeAnimation() {
		observer.unobserve( lottie );
		if ( dotLottie ) {
			started = false;
			loaded = false;
			dotLottie.destroy();
			dotLottie = null;
		}
	}

	function setAnimation() {
		let breakpoint = null;

		config.breakpoints.forEach( ( bp ) => {
			if ( bp.minWidth < window.innerWidth ) {
				breakpoint = bp;
			}
		} );

		if ( breakpoint && current.src !== breakpoint.src ) {
			current = breakpoint;

			removeAnimation();

			if ( ! config.overlay ) {
				lottie.classList.add( 'lottie-img-hidden' );
			}

			if ( ! isCoverBlock ) {
				placeCanvas();
			}

			// For cover blocks, use 'cover' fit to fill the entire canvas
			const lottieConfig = {
				canvas,
				src: current.src,
				...playerConfig,
				renderConfig: getRenderConfig(),
			};

			if ( isCoverBlock ) {
				lottieConfig.layout = {
					fit: 'cover',
					align: [ 0.5, 0.5 ],
				};
			}

			dotLottie = new DotLottie( lottieConfig );

			if ( stillFrame ) {
				const player = dotLottie;
				player.addEventListener( 'load', () => {
					player.setFrame(
						fallback === 'show-first-frame'
							? 0
							: player.totalFrames - 1
					);
					player.pause();
				} );
			}

			// Set a JS accessible reference on the elements.
			canvas.lottie = dotLottie;
			lottie.lottie = dotLottie;

			observer.observe( lottie );

			// Add a styling hook.
			canvas.className = img.className || '';
			lottie.classList.add( 'lottie-initialized' );

			lottie.dispatchEvent( new CustomEvent( 'lottieReady' ) );
		}

		if ( ! breakpoint ) {
			current = {};
			removeAnimation();
			lottie.classList.remove(
				'lottie-img-hidden',
				'lottie-initialized'
			);
		}
	}

	if ( ! stillFrame && config.trigger === 'click' ) {
		img.parentElement.addEventListener( 'click', () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.play();
			}
		} );
	}

	if ( ! stillFrame && config.trigger === 'hover' ) {
		img.parentElement.addEventListener( 'mouseenter', () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.setMode( 'forward' );
				dotLottie.play();
			}
		} );
		img.parentElement.addEventListener( 'mouseleave', () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.setMode( 'reverse' );
				dotLottie.play();
			}
		} );
	}

	redrawOnPixelRatioChange( () => dotLottie );

	window.addEventListener( 'resize', () => {
		requestAnimationFrame( () => {
			if ( ! isCoverBlock ) {
				placeCanvas();
			}
			setAnimation();
		} );
	} );

	if ( ! isLazy ) {
		setAnimation();
	}
} );

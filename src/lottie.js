/* global IntersectionObserver, requestAnimationFrame */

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

	if ( prefersReducedMotion ) {
		if (
			fallback === 'show-first-frame' ||
			fallback === 'show-last-frame'
		) {
			lottie.classList.add( 'lottie-img-hidden' );
			lottie.classList.add( 'lottie-lite-reduced-motion-container' );
			const canvas = document.createElement( 'canvas' );
			canvas.id = config.id;

			canvas.style.opacity = 1.0;
			canvas.style.width = img.style.width || '100%';
			canvas.style.height = img.style.height || '100%';

			if ( lottie.classList.contains( 'wp-block-cover' ) ) {
				// Keep the canvas below the overlay and inner container.
				img.after( canvas );
			} else {
				img.parentElement.appendChild( canvas );
			}
			let breakpoint = null;
			config.breakpoints.forEach( ( bp ) => {
				if ( bp.minWidth < window.innerWidth ) {
					breakpoint = bp;
				}
			} );
			if ( breakpoint ) {
				const dotLottie = new DotLottie( {
					canvas,
					src: breakpoint.src,
					autoplay: false,
					loop: false,
					renderConfig: getRenderConfig(),
				} );
				redrawOnPixelRatioChange( () => dotLottie );
				dotLottie.addEventListener( 'load', () => {
					if ( fallback === 'show-first-frame' ) {
						const firstFrame = 0;
						dotLottie.setFrame( firstFrame );
					} else if ( fallback === 'show-last-frame' ) {
						const lastFrame = dotLottie.totalFrames - 1;
						dotLottie.setFrame( lastFrame );
					}
					dotLottie.pause();
				} );
			}
			return;
		}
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

	const playerConfig = {
		mode: 'forward',
		autoplay: ! config.trigger || config.trigger === '',
		loop: false,
	};

	if ( config?.trigger !== 'hover' ) {
		playerConfig.loop = config?.loop ?? true;
	}

	if ( config?.bounce ) {
		playerConfig.mode = 'bounce';
	}

	let current = {};
	let dotLottie;
	let loaded = false;
	let started = false;

	// Only animate when in view.
	const observer = new IntersectionObserver(
		( entries ) => {
			entries.forEach( ( entry ) => {
				if ( entry.isIntersecting ) {
					if ( ! loaded && isLazy ) {
						loaded = true;
						setAnimation();
					}

					if ( ! config.trigger && ! started && dotLottie ) {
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

			// Extract intrinsic width & height.
			// For cover blocks, don't set aspect ratio - let it fill the container
			if ( ! isCoverBlock ) {
				if ( current.width && current.height ) {
					canvas.style.aspectRatio = `${ breakpoint.width } / ${ breakpoint.height }`;
				} else {
					const dims = canvas.getBoundingClientRect();
					canvas.style.aspectRatio = `${ dims.width } / ${ dims.height }`;
				}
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

	if ( config.trigger === 'click' ) {
		img.parentElement.addEventListener( 'click', () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.play();
			}
		} );
	}

	if ( config.trigger === 'hover' ) {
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
		requestAnimationFrame( setAnimation );
	} );

	if ( ! isLazy ) {
		setAnimation();
	}
} );

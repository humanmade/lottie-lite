/* global IntersectionObserver, ResizeObserver, requestAnimationFrame */

import './utils/wasm';
import { DotLottie } from '@lottiefiles/dotlottie-web';

import { getRenderConfig } from './utils/render-config';
import './lottie.css';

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

	// The standalone animation block has no image; the canvas fills the block.
	const isAnimationBlock = lottie.classList.contains(
		'wp-block-lottie-lite-animation'
	);

	if ( ! img && ! isAnimationBlock ) {
		return;
	}

	const config = JSON.parse( lottie.dataset.lottie );

	// Accessibility: Detect prefers-reduced-motion
	const prefersReducedMotion = window.matchMedia(
		'(prefers-reduced-motion: reduce)'
	).matches;
	// Option: config.reducedMotionFallback: 'no-change' | 'show-first-frame' | 'show-last-frame' | 'show-frame' | 'hide'
	// config.reducedMotionFrame: the frame (0-based) held by 'show-frame', clamped to the animation's range
	// Default: 'show-first-frame' for the animation block, 'hide' otherwise (for backward compatibility)
	const fallback =
		config.reducedMotionFallback ||
		( isAnimationBlock ? 'show-first-frame' : 'hide' );

	const stillFrame =
		prefersReducedMotion &&
		( fallback === 'show-first-frame' ||
			fallback === 'show-last-frame' ||
			fallback === 'show-frame' );

	if ( prefersReducedMotion ) {
		if ( fallback === 'hide' ) {
			// Show static image, do not initialize animation
			if ( isAnimationBlock ) {
				// There is no image to fall back to.
				lottie.hidden = true;
				return;
			}
			lottie.classList.remove( 'lottie-img-hidden' );
			return;
		}
	}

	// Create canvas.
	const canvas = document.createElement( 'canvas' );
	canvas.id = config.id;

	// The animation block always waits until it is in view.
	const isLazy = isAnimationBlock || img.loading === 'lazy';

	// Check if this is a cover block
	const isCoverBlock = lottie.classList.contains( 'wp-block-cover' );

	// Image blocks size the canvas to match the image.
	const placesCanvas = ! isCoverBlock && ! isAnimationBlock;

	if ( isAnimationBlock ) {
		lottie.appendChild( canvas );
	} else if ( isCoverBlock ) {
		// Keep the canvas below the overlay and inner container.
		img.after( canvas );
	} else {
		// Append - ensure if a link is used the canvas is inside to pick up clickable area.
		img.parentElement.appendChild( canvas );
	}

	// Hide image if not overlaying.
	if ( ! isAnimationBlock && ! config.overlay ) {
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

	// Media & Text saved with "crop to fill" shows the image as the figure's background.
	const fillsMedia = lottie.classList.contains( 'is-image-fill' );

	// Sizes and positions the canvas to cover the image.
	function placeCanvas() {
		if ( fillsMedia ) {
			canvas.style.left = '0';
			canvas.style.top = '0';
			canvas.style.width = '100%';
			canvas.style.height = '100%';
			return;
		}

		canvas.style.left = `${ img.offsetLeft }px`;
		canvas.style.top = `${ img.offsetTop }px`;
		canvas.style.width = `${ img.offsetWidth }px`;
		canvas.style.height = `${ img.offsetHeight }px`;
	}

	if ( placesCanvas ) {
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

	function setAspectRatio( width, height ) {
		lottie.style.setProperty(
			'--lottie-lite-aspect-ratio',
			`${ width } / ${ height }`
		);
	}

	// The largest breakpoint below the viewport width, or null.
	function matchingBreakpoint() {
		let breakpoint = null;

		config.breakpoints.forEach( ( bp ) => {
			if ( bp.minWidth < window.innerWidth ) {
				breakpoint = bp;
			}
		} );

		return breakpoint;
	}

	function setAnimation() {
		const breakpoint = matchingBreakpoint();

		// The animation block takes no space when no breakpoint matches.
		if ( isAnimationBlock ) {
			lottie.hidden = ! breakpoint;
		}

		if ( breakpoint && current.src !== breakpoint.src ) {
			current = breakpoint;

			removeAnimation();

			if ( ! isAnimationBlock && ! config.overlay ) {
				lottie.classList.add( 'lottie-img-hidden' );
			}

			if ( placesCanvas ) {
				placeCanvas();
			}

			const lottieConfig = {
				canvas,
				src: current.src,
				...playerConfig,
				renderConfig: getRenderConfig(),
			};

			// Crop the animation to fill the box when the block asks for it.
			const fit = config.fit || ( isCoverBlock ? 'cover' : 'contain' );
			if ( fit === 'cover' ) {
				lottieConfig.layout = {
					fit: 'cover',
					align: [ 0.5, 0.5 ],
				};
			}

			dotLottie = new DotLottie( lottieConfig );
			const player = dotLottie;

			if ( isAnimationBlock ) {
				// Size the block to the animation.
				if ( current.width > 0 && current.height > 0 ) {
					setAspectRatio( current.width, current.height );
				} else {
					player.addEventListener( 'load', () => {
						if ( player !== dotLottie ) {
							return;
						}
						const { width, height } = player.animationSize();
						if ( width > 0 && height > 0 ) {
							setAspectRatio( width, height );
						}
					} );
				}
			}

			if ( stillFrame ) {
				player.addEventListener( 'load', () => {
					let frame = player.totalFrames - 1;
					if ( fallback === 'show-first-frame' ) {
						frame = 0;
					} else if ( fallback === 'show-frame' ) {
						frame = Math.min(
							Math.max(
								0,
								Number( config.reducedMotionFrame ) || 0
							),
							frame
						);
					}
					player.setFrame( frame );
					player.pause();
				} );
			}

			// Set a JS accessible reference on the elements.
			canvas.lottie = dotLottie;
			lottie.lottie = dotLottie;

			observer.observe( lottie );

			// Add a styling hook.
			if ( ! isAnimationBlock ) {
				canvas.className = img.className || '';
			}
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

	const triggerTarget = isAnimationBlock ? lottie : img?.parentElement;

	// An animation with alternative text can be triggered from the keyboard.
	const isFocusable =
		isAnimationBlock &&
		! stillFrame &&
		lottie.getAttribute( 'role' ) === 'img';

	if ( ! stillFrame && config.trigger === 'click' ) {
		const playAnimation = () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.play();
			}
		};

		triggerTarget.addEventListener( 'click', playAnimation );

		if ( isFocusable ) {
			lottie.tabIndex = 0;
			lottie.addEventListener( 'keydown', ( event ) => {
				if ( event.key === 'Enter' || event.key === ' ' ) {
					event.preventDefault();
					playAnimation();
				}
			} );
		}
	}

	if ( ! stillFrame && config.trigger === 'hover' ) {
		const playForward = () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.setMode( 'forward' );
				dotLottie.play();
			}
		};
		const playReverse = () => {
			if ( dotLottie?.isLoaded ) {
				dotLottie.setMode( 'reverse' );
				dotLottie.play();
			}
		};

		triggerTarget.addEventListener( 'mouseenter', playForward );
		triggerTarget.addEventListener( 'mouseleave', playReverse );

		if ( isFocusable ) {
			lottie.tabIndex = 0;
			lottie.addEventListener( 'focus', playForward );
			lottie.addEventListener( 'blur', playReverse );
		}
	}

	redrawOnPixelRatioChange( () => dotLottie );

	window.addEventListener( 'resize', () => {
		requestAnimationFrame( () => {
			if ( placesCanvas ) {
				placeCanvas();
			}
			setAnimation();
		} );
	} );

	if ( ! isLazy ) {
		setAnimation();
	} else if ( isAnimationBlock ) {
		lottie.hidden = ! matchingBreakpoint();
	}
} );

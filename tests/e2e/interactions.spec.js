const { test, expect } = require( '@playwright/test' );
const {
	blockMarkup,
	centrePixel,
	colourAnimation,
	createPosts,
	lottieAttribute,
	waitForPlayers,
} = require( './utils/lottie' );

const SIZE = { width: 1200, height: 900 };

/**
 * Image block markup with the given Lottie settings.
 *
 * @param {Object} options Lottie settings that override the defaults.
 * @return {string} Block markup.
 */
function imageBlock( options ) {
	return blockMarkup(
		'image',
		lottieAttribute(
			colourAnimation( SIZE.width, SIZE.height ),
			options,
			SIZE
		),
		SIZE
	);
}

/**
 * Reads a property of the first block's player.
 *
 * @param {import('@playwright/test').Page} page     Page with a Lottie block.
 * @param {string}                          property Player property name.
 * @return {Promise<*>} Property value.
 */
function player( page, property ) {
	return page.evaluate(
		( name ) => document.querySelector( '[data-lottie]' ).lottie[ name ],
		property
	);
}

const posts = {
	autoplay: imageBlock( {} ),
	click: imageBlock( { trigger: 'click' } ),
	hover: imageBlock( { trigger: 'hover' } ),
	once: imageBlock( { loop: false } ),
	bounce: imageBlock( { bounce: true } ),
	'reduced-hide': imageBlock( {} ),
	'reduced-no-change': imageBlock( { reducedMotionFallback: 'no-change' } ),
	'reduced-first': imageBlock( {
		reducedMotionFallback: 'show-first-frame',
	} ),
	'reduced-last': imageBlock( { reducedMotionFallback: 'show-last-frame' } ),
	'reduced-frame': imageBlock( {
		reducedMotionFallback: 'show-frame',
		reducedMotionFrame: 20,
	} ),
	'reduced-frame-past-end': imageBlock( {
		reducedMotionFallback: 'show-frame',
		reducedMotionFrame: 999,
	} ),
	'reduced-first-overlay': imageBlock( {
		overlay: true,
		reducedMotionFallback: 'show-first-frame',
	} ),
	// A portrait animation in a landscape cover, so only a 'cover' fit reaches the sides.
	'reduced-first-cover': blockMarkup(
		'cover',
		lottieAttribute(
			colourAnimation( 400, 1200 ),
			{ reducedMotionFallback: 'show-first-frame' },
			SIZE
		),
		SIZE,
		{ dim: 50 }
	),
	'reduced-first-breakpoint': imageBlock( {
		reducedMotionFallback: 'show-first-frame',
		breakpoints: [
			{
				file: 0,
				src: colourAnimation( SIZE.width, SIZE.height ),
				minWidth: 600,
				...SIZE,
			},
		],
	} ),
};

let links;

test.beforeAll( async ( { browser }, testInfo ) => {
	links = await createPosts( browser, testInfo.project.use.baseURL, posts );
} );

test.describe( 'Playback settings', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test( 'plays on its own without a trigger', async ( { page } ) => {
		await page.goto( links.autoplay );
		await waitForPlayers( page );
		await expect.poll( () => player( page, 'isPlaying' ) ).toBe( true );
		expect( await player( page, 'loop' ) ).toBe( true );
	} );

	test( 'click trigger waits for a click', async ( { page } ) => {
		await page.goto( links.click );
		await waitForPlayers( page );
		await page.waitForTimeout( 500 );
		expect( await player( page, 'isPlaying' ) ).toBe( false );

		await page.locator( '[data-lottie] canvas' ).click();
		await expect.poll( () => player( page, 'isPlaying' ) ).toBe( true );
	} );

	test( 'hover trigger plays forward on enter and reverse on leave', async ( {
		page,
	} ) => {
		await page.goto( links.hover );
		await waitForPlayers( page );
		await page.waitForTimeout( 500 );
		expect( await player( page, 'isPlaying' ) ).toBe( false );
		expect( await player( page, 'currentFrame' ) ).toBe( 0 );

		const canvas = page.locator( '[data-lottie] canvas' );
		await canvas.hover();
		await expect.poll( () => player( page, 'isPlaying' ) ).toBe( true );
		expect( await player( page, 'mode' ) ).toBe( 'forward' );
		await expect
			.poll( () => player( page, 'currentFrame' ) )
			.toBeGreaterThan( 0 );

		// Let the forward pass finish, then leave: it plays back towards frame 0.
		await expect
			.poll( () => player( page, 'isPlaying' ), { timeout: 5000 } )
			.toBe( false );
		const leftAt = await player( page, 'currentFrame' );
		await page.mouse.move( 1, 1 );
		await expect.poll( () => player( page, 'mode' ) ).toBe( 'reverse' );
		await expect
			.poll( () => player( page, 'currentFrame' ) )
			.toBeLessThan( leftAt - 5 );

		const reenteredAt = await player( page, 'currentFrame' );
		await canvas.hover();
		await expect.poll( () => player( page, 'mode' ) ).toBe( 'forward' );
		await expect
			.poll( () => player( page, 'currentFrame' ) )
			.toBeGreaterThan( reenteredAt );
	} );

	test( 'loop off stops on the last frame after one play', async ( {
		page,
	} ) => {
		await page.goto( links.once );
		await waitForPlayers( page );
		expect( await player( page, 'loop' ) ).toBe( false );
		// The animation lasts one second.
		await expect
			.poll( () => player( page, 'isPlaying' ), { timeout: 5000 } )
			.toBe( false );
		const total = await player( page, 'totalFrames' );
		expect( await player( page, 'currentFrame' ) ).toBeGreaterThanOrEqual(
			total - 2
		);
	} );

	test( 'bounce plays back and forth', async ( { page } ) => {
		await page.goto( links.bounce );
		await waitForPlayers( page );
		expect( await player( page, 'mode' ) ).toBe( 'bounce' );

		// Sample frames over three seconds: they should rise and also fall.
		const frames = await page.evaluate(
			() =>
				new Promise( ( resolve ) => {
					const lottie =
						document.querySelector( '[data-lottie]' ).lottie;
					const samples = [];
					const timer = setInterval( () => {
						samples.push( lottie.currentFrame );
						if ( samples.length === 60 ) {
							clearInterval( timer );
							resolve( samples );
						}
					}, 50 );
				} )
		);
		const steps = frames
			.slice( 1 )
			.map( ( frame, i ) => frame - frames[ i ] );
		expect( steps.some( ( step ) => step > 0 ) ).toBe( true );
		// A loop wrapping back to frame 0 is one big drop; bounce steps back gradually.
		expect( steps.some( ( step ) => step < 0 && step > -10 ) ).toBe( true );
	} );
} );

test.describe( 'Reduced motion', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test.beforeEach( async ( { page } ) => {
		await page.emulateMedia( { reducedMotion: 'reduce' } );
	} );

	const colourName = async ( page ) => {
		const [ r, , b, a ] = await centrePixel( page );
		if ( a < 200 ) {
			return 'blank';
		}
		if ( r > 200 && b < 60 ) {
			return 'red';
		}
		return b > 200 && r < 60 ? 'blue' : `rgb(${ r }, ${ b })`;
	};

	test( 'hides the animation by default', async ( { page } ) => {
		await page.goto( links[ 'reduced-hide' ] );
		const block = page.locator( '[data-lottie]' );
		await expect( block ).not.toHaveClass( /lottie-img-hidden/ );
		await expect( block.locator( 'img' ) ).toHaveCSS(
			'visibility',
			'visible'
		);
		await expect( block.locator( 'canvas' ) ).toHaveCount( 0 );
	} );

	test( 'no-change plays as normal', async ( { page } ) => {
		await page.goto( links[ 'reduced-no-change' ] );
		await waitForPlayers( page );
		await expect.poll( () => player( page, 'isPlaying' ) ).toBe( true );
	} );

	for ( const [ name, colour ] of [
		[ 'reduced-first', 'red' ],
		[ 'reduced-last', 'blue' ],
	] ) {
		const frame = name === 'reduced-first' ? 'first' : 'last';
		test( `show-${ frame }-frame shows a still of the ${ frame } frame`, async ( {
			page,
		} ) => {
			await page.goto( links[ name ] );
			const block = page.locator( '[data-lottie]' );
			await expect( block ).toHaveClass( /lottie-img-hidden/ );
			await expect( block ).toHaveClass(
				/lottie-lite-reduced-motion-container/
			);
			await expect.poll( () => colourName( page ) ).toBe( colour );
			// It stays on that frame.
			await page.waitForTimeout( 1500 );
			expect( await colourName( page ) ).toBe( colour );
		} );
	}

	test( 'show-frame holds the chosen frame', async ( { page } ) => {
		await page.goto( links[ 'reduced-frame' ] );
		await waitForPlayers( page );
		await expect( page.locator( '[data-lottie]' ) ).toHaveClass(
			/lottie-lite-reduced-motion-container/
		);
		expect( await player( page, 'isPlaying' ) ).toBe( false );
		expect( await player( page, 'currentFrame' ) ).toBeGreaterThanOrEqual(
			19
		);
		expect( await player( page, 'currentFrame' ) ).toBeLessThanOrEqual(
			21
		);
		// It stays on that frame.
		await page.waitForTimeout( 1500 );
		expect( await player( page, 'isPlaying' ) ).toBe( false );
		expect( await player( page, 'currentFrame' ) ).toBeGreaterThanOrEqual(
			19
		);
		expect( await player( page, 'currentFrame' ) ).toBeLessThanOrEqual(
			21
		);
	} );

	test( 'show-frame stops at the last frame when the frame is past the end', async ( {
		page,
	} ) => {
		await page.goto( links[ 'reduced-frame-past-end' ] );
		await waitForPlayers( page );
		const total = await player( page, 'totalFrames' );
		expect( await player( page, 'isPlaying' ) ).toBe( false );
		expect( await player( page, 'currentFrame' ) ).toBeGreaterThanOrEqual(
			total - 2
		);
		await expect.poll( () => colourName( page ) ).toBe( 'blue' );
	} );

	test( 'show-first-frame keeps the image visible when overlaying', async ( {
		page,
	} ) => {
		await page.goto( links[ 'reduced-first-overlay' ] );
		await waitForPlayers( page );
		const block = page.locator( '[data-lottie]' );
		await expect( block ).not.toHaveClass( /lottie-img-hidden/ );
		await expect( block.locator( 'img' ) ).toHaveCSS(
			'visibility',
			'visible'
		);
		await expect.poll( () => colourName( page ) ).toBe( 'red' );
		expect( await player( page, 'isPlaying' ) ).toBe( false );
	} );

	test( 'show-first-frame fills a cover block below its overlay', async ( {
		page,
	} ) => {
		await page.goto( links[ 'reduced-first-cover' ] );
		await waitForPlayers( page );
		await expect.poll( () => colourName( page ) ).toBe( 'red' );
		const result = await page.evaluate( () => {
			const block = document.querySelector( '[data-lottie]' );
			const canvas = block.querySelector( 'canvas' );
			const box = ( el ) => {
				const { x, y, width, height } = el.getBoundingClientRect();
				return { x, y, width, height };
			};
			const { x, y } = box( block );
			const elements = document.elementsFromPoint( x + 10, y + 10 );
			const overlayIndex = elements.findIndex( ( el ) =>
				el.classList.contains( 'wp-block-cover__background' )
			);
			const copy = document.createElement( 'canvas' );
			copy.width = canvas.width;
			copy.height = canvas.height;
			const context = copy.getContext( '2d' );
			context.drawImage( canvas, 0, 0 );
			const edge = [
				...context.getImageData(
					Math.round( 5 * window.devicePixelRatio ),
					Math.floor( canvas.height / 2 ),
					1,
					1
				).data,
			];
			return {
				block: box( block ),
				canvas: box( canvas ),
				edge,
				overlayAboveCanvas:
					overlayIndex !== -1 &&
					overlayIndex < elements.indexOf( canvas ),
			};
		} );
		for ( const key of [ 'x', 'y', 'width', 'height' ] ) {
			expect(
				Math.abs( result.canvas[ key ] - result.block[ key ] )
			).toBeLessThanOrEqual( 2 );
		}
		expect( result.overlayAboveCanvas ).toBe( true );
		// The frame fills the cover to its left edge.
		const [ r, , b, a ] = result.edge;
		expect( a ).toBeGreaterThan( 200 );
		expect( r ).toBeGreaterThan( 200 );
		expect( b ).toBeLessThan( 60 );
	} );

	test( 'show-first-frame follows the breakpoints on resize', async ( {
		page,
	} ) => {
		await page.setViewportSize( { width: 400, height: 900 } );
		await page.goto( links[ 'reduced-first-breakpoint' ] );
		const block = page.locator( '[data-lottie]' );
		const image = block.locator( 'img' );
		await expect( image ).toHaveCSS( 'visibility', 'visible' );
		await expect( block ).not.toHaveClass( /lottie-img-hidden/ );
		await expect( block ).not.toHaveClass( /lottie-initialized/ );

		await page.setViewportSize( { width: 1280, height: 900 } );
		await waitForPlayers( page );
		await expect( block ).toHaveClass( /lottie-img-hidden/ );
		await expect( image ).toHaveCSS( 'visibility', 'hidden' );
		await expect.poll( () => colourName( page ) ).toBe( 'red' );

		await page.setViewportSize( { width: 400, height: 900 } );
		await expect( block ).not.toHaveClass( /lottie-img-hidden/ );
		await expect( image ).toHaveCSS( 'visibility', 'visible' );
	} );
} );

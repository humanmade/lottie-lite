const { test, expect } = require( '@playwright/test' );
const {
	blockMarkup,
	centrePixel,
	colourAnimation,
	createPosts,
	lottieAttribute,
	placeholderImage,
	waitForPlayers,
} = require( './utils/lottie' );

const BLOCKS = [ 'image', 'cover', 'media-text' ];
const MODES = { replace: false, overlay: true };
const LARGE = { width: 1200, height: 900 };
const SMALL = { width: 300, height: 225 };

/**
 * Returns the bounding boxes of the block's elements, and the elements stacked
 * at a point inside the block, from top to bottom.
 *
 * @param {import('@playwright/test').Page} page Page with one Lottie block.
 * @return {Promise<Object>} Layout details.
 */
function layout( page ) {
	return page.evaluate( () => {
		const block = document.querySelector( '[data-lottie]' );
		const img = block.querySelector( 'img' );
		const canvas = block.querySelector( 'canvas' );
		const box = ( el ) => {
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		};
		const imgBox = box( img );
		const probe = block.classList.contains( 'wp-block-cover' )
			? { x: imgBox.x + 10, y: imgBox.y + 10 }
			: {
					x: imgBox.x + imgBox.width / 2,
					y: imgBox.y + imgBox.height / 2,
			  };
		const elements = document.elementsFromPoint( probe.x, probe.y );
		const top = elements[ 0 ].tagName.toLowerCase();
		const overlayIndex = elements.findIndex( ( el ) =>
			el.classList.contains( 'wp-block-cover__background' )
		);
		const stack = elements
			.map( ( el ) => el.tagName.toLowerCase() )
			.filter( ( tag ) => tag === 'canvas' || tag === 'img' );
		const canvasIndex = elements.indexOf( canvas );
		const link = block.querySelector( 'a' );
		let linkOnTop = null;
		if ( link ) {
			const r = link.getBoundingClientRect();
			linkOnTop = link.contains(
				document.elementFromPoint(
					r.x + r.width / 2,
					r.y + r.height / 2
				)
			);
		}
		return {
			block: box( block ),
			img: imgBox,
			canvas: box( canvas ),
			imgVisibility: window.getComputedStyle( img ).visibility,
			canvasOpacity: window.getComputedStyle( canvas ).opacity,
			top,
			stack,
			overlayAboveCanvas:
				overlayIndex !== -1 && overlayIndex < canvasIndex,
			linkOnTop,
		};
	} );
}

/**
 * Expects two boxes to match within two pixels.
 *
 * @param {Object} actual   Box to check.
 * @param {Object} expected Box it should match.
 */
function expectSameBox( actual, expected ) {
	for ( const key of [ 'x', 'y', 'width', 'height' ] ) {
		expect(
			Math.abs( actual[ key ] - expected[ key ] ),
			`${ key }: ${ actual[ key ] } vs ${ expected[ key ] }`
		).toBeLessThanOrEqual( 2 );
	}
}

/**
 * Reads the first block's canvas pixel near its left edge, at mid height.
 *
 * @param {import('@playwright/test').Page} page Page with one Lottie block.
 * @return {Promise<number[]>} RGBA values.
 */
function leftEdgePixel( page ) {
	return page.evaluate( () => {
		const canvas = document.querySelector( '[data-lottie] canvas' );
		const copy = document.createElement( 'canvas' );
		copy.width = canvas.width;
		copy.height = canvas.height;
		const context = copy.getContext( '2d' );
		context.drawImage( canvas, 0, 0 );
		return [
			...context.getImageData(
				Math.round( 5 * window.devicePixelRatio ),
				Math.floor( canvas.height / 2 ),
				1,
				1
			).data,
		];
	} );
}

/**
 * Whether the canvas is painted red near its left edge.
 *
 * @param {import('@playwright/test').Page} page Page with one Lottie block.
 * @return {Promise<boolean>} True when that pixel is opaque red.
 */
async function leftEdgeFilled( page ) {
	const [ r, , b, a ] = await leftEdgePixel( page );
	return a > 200 && r > 200 && b < 60;
}

/**
 * Whether nothing is painted near the canvas's left edge, on any frame.
 *
 * @param {import('@playwright/test').Page} page Page with one Lottie block.
 * @return {Promise<boolean>} True when that pixel is transparent.
 */
async function leftEdgeEmpty( page ) {
	const [ , , , a ] = await leftEdgePixel( page );
	return a < 50;
}

test.describe( 'Animation placement', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	const contents = {};
	for ( const type of BLOCKS ) {
		for ( const [ mode, overlay ] of Object.entries( MODES ) ) {
			contents[ `${ type }-${ mode }` ] = blockMarkup(
				type,
				lottieAttribute(
					colourAnimation( LARGE.width, LARGE.height ),
					{ overlay },
					LARGE
				),
				LARGE
			);
		}
	}
	contents[ 'image-small' ] = blockMarkup(
		'image',
		lottieAttribute(
			colourAnimation( SMALL.width, SMALL.height ),
			{},
			SMALL
		),
		SMALL
	);
	contents[ 'cover-dim' ] = blockMarkup(
		'cover',
		lottieAttribute(
			colourAnimation( LARGE.width, LARGE.height ),
			{},
			LARGE
		),
		LARGE,
		{ dim: 50 }
	);
	contents[ 'cover-dim-span-first' ] = blockMarkup(
		'cover',
		lottieAttribute(
			colourAnimation( LARGE.width, LARGE.height ),
			{},
			LARGE
		),
		LARGE,
		{ dim: 50, spanFirst: true }
	);
	{
		// Media & Text saved with "crop to fill" by older editor versions shows
		// the image as the figure background and shrinks the img to 1px.
		const img = placeholderImage( LARGE.width, LARGE.height );
		// A portrait animation in the landscape media area: only a cover fit reaches the sides.
		const mediaText = ( options ) => {
			const attrs = JSON.stringify(
				lottieAttribute( colourAnimation( 400, 1200 ), options )
			);
			return `<!-- wp:media-text {"mediaType":"image","imageFill":true,"lottie":${ attrs }} --><div class="wp-block-media-text is-stacked-on-mobile is-image-fill"><figure class="wp-block-media-text__media" style="background-image:url(${ img });background-position:50% 50%"><img src="${ img }" alt=""/></figure><div class="wp-block-media-text__content"><!-- wp:paragraph --><p>Media and text</p><!-- /wp:paragraph --></div></div><!-- /wp:media-text -->`;
		};
		contents[ 'media-text-fill' ] = mediaText( {} );
		contents[ 'media-text-fill-cover' ] = mediaText( { fit: 'cover' } );

		// A square crop of a portrait animation: only a cover fit reaches the sides.
		const croppedImage = ( options ) => {
			const attrs = JSON.stringify(
				lottieAttribute( colourAnimation( 400, 1200 ), options )
			);
			return `<!-- wp:image {"aspectRatio":"1","scale":"cover","lottie":${ attrs }} --><figure class="wp-block-image"><img src="${ img }" alt="" style="aspect-ratio:1;object-fit:cover"/></figure><!-- /wp:image -->`;
		};
		contents[ 'image-cropped' ] = croppedImage( {} );
		contents[ 'image-cropped-fill' ] = croppedImage( { fit: 'cover' } );

		// A portrait animation in a landscape cover: only a cover fit reaches the sides.
		contents[ 'cover-contain' ] = blockMarkup(
			'cover',
			lottieAttribute( colourAnimation( 400, 1200 ), {
				fit: 'contain',
			} ),
			LARGE
		);
	}
	contents[ 'image-no-size' ] = blockMarkup(
		'image',
		lottieAttribute( colourAnimation( LARGE.width, LARGE.height ) ),
		LARGE
	);
	contents[ 'image-caption' ] = blockMarkup(
		'image',
		lottieAttribute(
			colourAnimation( SMALL.width, SMALL.height ),
			{},
			SMALL
		),
		SMALL
	).replace(
		'</figure>',
		'<figcaption class="wp-element-caption">Caption</figcaption></figure>'
	);
	contents[ 'image-link' ] = blockMarkup(
		'image',
		lottieAttribute(
			colourAnimation( SMALL.width, SMALL.height ),
			{},
			SMALL
		),
		SMALL
	).replace( /(<img [^>]*>)/, '<a href="#image-link">$1</a>' );

	let links;
	test.beforeAll( async ( { browser }, testInfo ) => {
		links = await createPosts(
			browser,
			testInfo.project.use.baseURL,
			contents
		);
	} );

	for ( const type of BLOCKS ) {
		for ( const mode of Object.keys( MODES ) ) {
			test( `${ type } block in ${ mode } mode`, async ( { page } ) => {
				await page.goto( links[ `${ type }-${ mode }` ] );
				await waitForPlayers( page );
				const result = await layout( page );

				expect( result.canvasOpacity ).toBe( '1' );
				expect( result.imgVisibility ).toBe(
					mode === 'replace' ? 'hidden' : 'visible'
				);

				if ( type === 'cover' ) {
					// The animation fills the cover, above the background image.
					expectSameBox( result.canvas, result.block );
					// The cover's content stays above the animation and clickable.
					expect( result.linkOnTop ).toBe( true );
				} else {
					expectSameBox( result.canvas, result.img );
					// Nothing covers the animation.
					expect( result.top ).toBe( 'canvas' );
				}
				expect( result.stack.indexOf( 'canvas' ) ).toBe( 0 );
				if ( mode === 'overlay' ) {
					expect( result.stack ).toContain( 'img' );
				}
			} );
		}
	}

	test( 'image block narrower than its container', async ( { page } ) => {
		await page.goto( links[ 'image-small' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
	} );

	// The overlay paints above the canvas and the cover link stays on top.
	for ( const [ name, order ] of [
		[ 'cover-dim', 'image first' ],
		[ 'cover-dim-span-first', 'overlay first' ],
	] ) {
		test( `cover overlay tints the animation, ${ order }`, async ( {
			page,
		} ) => {
			await page.goto( links[ name ] );
			await waitForPlayers( page );
			const result = await layout( page );
			expectSameBox( result.canvas, result.block );
			expect( result.overlayAboveCanvas ).toBe( true );
			expect( result.linkOnTop ).toBe( true );
		} );
	}

	test( 'animation with no stored size matches the image', async ( {
		page,
	} ) => {
		await page.goto( links[ 'image-no-size' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
	} );

	test( 'image block with a caption', async ( { page } ) => {
		await page.goto( links[ 'image-caption' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
	} );

	test( 'linked image block', async ( { page } ) => {
		await page.goto( links[ 'image-link' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
		expect(
			await page.evaluate(
				() => !! document.querySelector( 'a > canvas' )
			)
		).toBe( true );
	} );

	test( 'canvas follows the image when the viewport shrinks', async ( {
		page,
	} ) => {
		await page.goto( links[ 'image-replace' ] );
		await waitForPlayers( page );
		const before = await layout( page );
		expectSameBox( before.canvas, before.img );

		await page.setViewportSize( { width: 360, height: 900 } );
		await expect
			.poll( async () => {
				const { canvas, img } = await layout( page );
				return (
					img.width < before.img.width &&
					[ 'x', 'y', 'width', 'height' ].every(
						( key ) => Math.abs( canvas[ key ] - img[ key ] ) <= 2
					)
				);
			} )
			.toBe( true );
	} );

	/**
	 * Waits until the first canvas has painted its centre, so the frame has rendered.
	 *
	 * @param {import('@playwright/test').Page} page Page with one Lottie block.
	 */
	async function waitForPaint( page ) {
		await expect
			.poll( async () => ( await centrePixel( page ) )[ 3 ] )
			.toBeGreaterThan( 200 );
	}

	test( 'media & text cropped to fill covers the media area', async ( {
		page,
	} ) => {
		await page.goto( links[ 'media-text-fill' ] );
		await waitForPlayers( page );
		const { canvas, media } = await page.evaluate( () => {
			const box = ( el ) => {
				const r = el.getBoundingClientRect();
				return { x: r.x, y: r.y, width: r.width, height: r.height };
			};
			return {
				canvas: box( document.querySelector( '[data-lottie] canvas' ) ),
				media: box(
					document.querySelector( '.wp-block-media-text__media' )
				),
			};
		} );
		expect( media.width ).toBeGreaterThan( 100 );
		expectSameBox( canvas, media );
		await waitForPaint( page );
		expect( await leftEdgeEmpty( page ) ).toBe( true );
	} );

	test( 'media & text cropped to fill crops the animation when fit is cover', async ( {
		page,
	} ) => {
		await page.goto( links[ 'media-text-fill-cover' ] );
		await waitForPlayers( page );
		await expect.poll( () => leftEdgeFilled( page ) ).toBe( true );
	} );

	test( 'cropped image shows the whole animation by default', async ( {
		page,
	} ) => {
		await page.goto( links[ 'image-cropped' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
		await waitForPaint( page );
		expect( await leftEdgeEmpty( page ) ).toBe( true );
	} );

	test( 'cropped image fills its box when fit is cover', async ( {
		page,
	} ) => {
		await page.goto( links[ 'image-cropped-fill' ] );
		await waitForPlayers( page );
		const result = await layout( page );
		expectSameBox( result.canvas, result.img );
		await expect.poll( () => leftEdgeFilled( page ) ).toBe( true );
	} );

	test( 'cover block shows the whole animation when fit is contain', async ( {
		page,
	} ) => {
		await page.goto( links[ 'cover-contain' ] );
		await waitForPlayers( page );
		await waitForPaint( page );
		expect( await leftEdgeEmpty( page ) ).toBe( true );
	} );
} );

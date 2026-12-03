const { expect } = require( '@playwright/test' );

/**
 * Builds a Lottie animation as a data URL: a rectangle filling the frame that
 * fades from red on the first frame to blue on the last.
 *
 * @param {number} width  Animation width.
 * @param {number} height Animation height.
 * @return {string} Data URL of the Lottie JSON.
 */
function colourAnimation( width, height ) {
	const lottie = {
		v: '5.7.4',
		fr: 30,
		ip: 0,
		op: 30,
		w: width,
		h: height,
		nm: 'colour',
		ddd: 0,
		assets: [],
		layers: [
			{
				ddd: 0,
				ind: 1,
				ty: 4,
				nm: 'fill',
				sr: 1,
				ks: {
					o: { a: 0, k: 100 },
					r: { a: 0, k: 0 },
					p: { a: 0, k: [ width / 2, height / 2, 0 ] },
					a: { a: 0, k: [ 0, 0, 0 ] },
					s: { a: 0, k: [ 100, 100, 100 ] },
				},
				ao: 0,
				shapes: [
					{
						ty: 'rc',
						d: 1,
						s: { a: 0, k: [ width, height ] },
						p: { a: 0, k: [ 0, 0 ] },
						r: { a: 0, k: 0 },
					},
					{
						ty: 'fl',
						c: {
							a: 1,
							k: [
								{
									t: 0,
									s: [ 1, 0, 0, 1 ],
									i: { x: [ 1 ], y: [ 1 ] },
									o: { x: [ 0 ], y: [ 0 ] },
								},
								{ t: 29, s: [ 0, 0, 1, 1 ] },
							],
						},
						o: { a: 0, k: 100 },
					},
				],
				ip: 0,
				op: 30,
				st: 0,
				bm: 0,
			},
		],
	};
	return `data:application/json;base64,${ Buffer.from(
		JSON.stringify( lottie )
	).toString( 'base64' ) }`;
}

/**
 * Builds a plain grey SVG placeholder image as a data URL.
 *
 * @param {number} width  Image width.
 * @param {number} height Image height.
 * @return {string} Data URL of the SVG.
 */
function placeholderImage( width, height ) {
	return `data:image/svg+xml;base64,${ Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${ width }" height="${ height }"><rect width="100%" height="100%" fill="#ccc"/></svg>`
	).toString( 'base64' ) }`;
}

/**
 * Builds the `lottie` block attribute.
 *
 * @param {string}  src     Animation URL.
 * @param {Object}  options Settings that override the defaults.
 * @param {?Object} size    Intrinsic animation size, as the plugin stores for uploaded JSON files.
 * @return {Object} Block attribute value.
 */
function lottieAttribute( src, options = {}, size = null ) {
	return {
		breakpoints: [ { file: 0, src, minWidth: 0, ...size } ],
		trigger: '',
		overlay: false,
		loop: true,
		...options,
	};
}

/**
 * Block markup for an image, cover or media & text block with a Lottie animation.
 *
 * @param {string}  type            One of 'image', 'cover' or 'media-text'.
 * @param {Object}  lottie          The `lottie` block attribute.
 * @param {Object}  size            Image size.
 * @param {number}  size.width      Image width.
 * @param {number}  size.height     Image height.
 * @param {Object}  cover           Cover block options.
 * @param {number}  cover.dim       Overlay opacity, 0 to 100.
 * @param {boolean} cover.spanFirst Put the overlay before the image, as older saves and featured image covers do.
 * @return {string} Serialized block markup, in the element order the WordPress 6.8+ editor saves unless `spanFirst` is set.
 */
function blockMarkup(
	type,
	lottie,
	{ width, height },
	{ dim = 0, spanFirst = false } = {}
) {
	const img = placeholderImage( width, height );
	const attrs = JSON.stringify( lottie );
	if ( type === 'cover' ) {
		const background = `<img class="wp-block-cover__image-background" alt="" src="${ img }" data-object-fit="cover"/>`;
		const overlay = `<span aria-hidden="true" class="wp-block-cover__background has-background-dim-${ dim } has-background-dim"></span>`;
		const layers = spanFirst ? overlay + background : background + overlay;
		return `<!-- wp:cover {"url":"${ img }","dimRatio":${ dim },"minHeight":400,"lottie":${ attrs }} --><div class="wp-block-cover" style="min-height:400px">${ layers }<div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p><a href="#cover-link">Cover link</a></p><!-- /wp:paragraph --></div></div><!-- /wp:cover -->`;
	}
	if ( type === 'media-text' ) {
		return `<!-- wp:media-text {"mediaType":"image","lottie":${ attrs }} --><div class="wp-block-media-text is-stacked-on-mobile"><figure class="wp-block-media-text__media"><img src="${ img }" width="${ width }" height="${ height }" alt=""/></figure><div class="wp-block-media-text__content"><!-- wp:paragraph --><p>Media and text</p><!-- /wp:paragraph --></div></div><!-- /wp:media-text -->`;
	}
	return `<!-- wp:image {"lottie":${ attrs }} --><figure class="wp-block-image"><img src="${ img }" width="${ width }" height="${ height }" alt=""/></figure><!-- /wp:image -->`;
}

/**
 * Creates published posts through the REST API.
 *
 * @param {import('@playwright/test').Browser} browser  Browser to log in with.
 * @param {string}                             baseURL  Site URL.
 * @param {Object<string,string>}              contents Post content keyed by name.
 * @return {Promise<Object<string,string>>} Permalinks keyed by name.
 */
async function createPosts( browser, baseURL, contents ) {
	const context = await browser.newContext( { baseURL } );
	const page = await context.newPage();
	await page.goto( '/wp-admin/' );
	const nonce = await (
		await page.request.get( '/wp-admin/admin-ajax.php?action=rest-nonce' )
	).text();
	const links = {};
	for ( const [ name, content ] of Object.entries( contents ) ) {
		const response = await page.request.post( '/?rest_route=/wp/v2/posts', {
			headers: { 'X-WP-Nonce': nonce },
			data: { title: `Lottie ${ name }`, content, status: 'publish' },
		} );
		expect( response.ok() ).toBeTruthy();
		links[ name ] = ( await response.json() ).link;
	}
	await context.close();
	return links;
}

/**
 * Waits until every Lottie block on the page has a loaded player.
 *
 * @param {import('@playwright/test').Page} page Page with Lottie blocks.
 */
async function waitForPlayers( page ) {
	await page.waitForFunction(
		() => {
			const blocks = [ ...document.querySelectorAll( '[data-lottie]' ) ];
			return (
				blocks.length > 0 &&
				blocks.every( ( el ) => el.lottie?.isLoaded )
			);
		},
		null,
		{ polling: 250 }
	);
}

/**
 * Reads the colour of the canvas pixel at the centre of the first Lottie block.
 *
 * @param {import('@playwright/test').Page} page Page with a Lottie block.
 * @return {Promise<number[]>} RGBA values.
 */
function centrePixel( page ) {
	return page.evaluate( () => {
		const canvas = document.querySelector( '[data-lottie] canvas' );
		const copy = document.createElement( 'canvas' );
		copy.width = canvas.width;
		copy.height = canvas.height;
		const context = copy.getContext( '2d' );
		context.drawImage( canvas, 0, 0 );
		return [
			...context.getImageData(
				Math.floor( canvas.width / 2 ),
				Math.floor( canvas.height / 2 ),
				1,
				1
			).data,
		];
	} );
}

module.exports = {
	blockMarkup,
	centrePixel,
	colourAnimation,
	createPosts,
	lottieAttribute,
	placeholderImage,
	waitForPlayers,
};

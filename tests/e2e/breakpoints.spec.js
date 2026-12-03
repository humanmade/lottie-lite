const { test, expect } = require( '@playwright/test' );

const animation = `data:application/json;base64,${ Buffer.from(
	JSON.stringify( {
		v: '5.7.4',
		fr: 30,
		ip: 0,
		op: 30,
		w: 400,
		h: 400,
		nm: 'circle',
		ddd: 0,
		assets: [],
		layers: [
			{
				ddd: 0,
				ind: 1,
				ty: 4,
				nm: 'circle',
				sr: 1,
				ks: {
					o: { a: 0, k: 100 },
					r: { a: 0, k: 0 },
					p: { a: 0, k: [ 200, 200, 0 ] },
					a: { a: 0, k: [ 0, 0, 0 ] },
					s: { a: 0, k: [ 100, 100, 100 ] },
				},
				ao: 0,
				shapes: [
					{
						ty: 'el',
						d: 1,
						s: { a: 0, k: [ 300, 300 ] },
						p: { a: 0, k: [ 0, 0 ] },
					},
					{
						ty: 'fl',
						c: { a: 0, k: [ 1, 0, 0, 1 ] },
						o: { a: 0, k: 100 },
					},
				],
				ip: 0,
				op: 30,
				st: 0,
				bm: 0,
			},
		],
	} )
).toString( 'base64' ) }`;

const image = `data:image/svg+xml;base64,${ Buffer.from(
	'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#ccc"/></svg>'
).toString( 'base64' ) }`;

const WIDE = { width: 1280, height: 900 };
const NARROW = { width: 400, height: 900 };

/**
 * Waits until the block shows a loaded animation over a hidden image.
 *
 * @param {import('@playwright/test').Page} page Page showing the Lottie block.
 */
async function expectAnimationShown( page ) {
	await page.waitForFunction(
		() => document.querySelector( '[data-lottie]' )?.lottie?.isLoaded,
		null,
		{ polling: 250 }
	);
	const block = page.locator( '[data-lottie]' );
	await expect( block ).toHaveClass( /lottie-initialized/ );
	await expect( block ).toHaveClass( /lottie-img-hidden/ );
	await expect( block.locator( 'canvas' ) ).toHaveCSS( 'opacity', '1' );
	await expect( block.locator( 'img' ) ).toHaveCSS( 'visibility', 'hidden' );
}

/**
 * Expects the block to show its image with the animation removed.
 *
 * @param {import('@playwright/test').Page} page Page showing the Lottie block.
 */
async function expectImageShown( page ) {
	const block = page.locator( '[data-lottie]' );
	await expect( block ).not.toHaveClass( /lottie-initialized/ );
	await expect( block ).not.toHaveClass( /lottie-img-hidden/ );
	await expect( block.locator( 'img' ) ).toHaveCSS( 'visibility', 'visible' );
}

test.describe( 'Breakpoints', () => {
	const urls = {};

	test.beforeAll( async ( { browser }, testInfo ) => {
		const context = await browser.newContext( {
			baseURL: testInfo.project.use.baseURL,
		} );
		const page = await context.newPage();
		await page.goto( '/wp-admin/' );
		const nonce = await (
			await page.request.get(
				'/wp-admin/admin-ajax.php?action=rest-nonce'
			)
		).text();
		const lottie = JSON.stringify( {
			breakpoints: [ { file: 0, src: animation, minWidth: 600 } ],
			trigger: '',
			overlay: false,
			loop: true,
		} );
		for ( const [ name, loading ] of [
			[ 'eager', '' ],
			[ 'lazy', ' loading="lazy"' ],
		] ) {
			const response = await page.request.post(
				'/?rest_route=/wp/v2/posts',
				{
					headers: { 'X-WP-Nonce': nonce },
					data: {
						title: `Lottie breakpoints ${ name }`,
						status: 'publish',
						content: `<!-- wp:image {"lottie":${ lottie }} --><figure class="wp-block-image"><img src="${ image }" width="400" height="400" alt=""${ loading }/></figure><!-- /wp:image -->`,
					},
				}
			);
			expect( response.ok() ).toBeTruthy();
			urls[ name ] = ( await response.json() ).link;
		}
		await context.close();
	} );

	test( 'animation comes back after leaving and re-entering its breakpoint', async ( {
		page,
	} ) => {
		await page.setViewportSize( WIDE );
		await page.goto( urls.eager );
		await expectAnimationShown( page );

		await page.setViewportSize( NARROW );
		await expectImageShown( page );

		await page.setViewportSize( WIDE );
		await expectAnimationShown( page );
	} );

	test( 'image is hidden when the animation loads after starting below its breakpoint', async ( {
		page,
	} ) => {
		await page.setViewportSize( NARROW );
		await page.goto( urls.eager );
		await expectImageShown( page );

		await page.setViewportSize( WIDE );
		await expectAnimationShown( page );
	} );

	test( 'lazy image below its breakpoint loads without errors once widened', async ( {
		page,
	} ) => {
		const errors = [];
		page.on( 'pageerror', ( error ) => errors.push( error.message ) );
		await page.setViewportSize( NARROW );
		await page.goto( urls.lazy );
		await expect( page.locator( '[data-lottie] img' ) ).toHaveAttribute(
			'loading',
			'lazy'
		);
		await expectImageShown( page );

		await page.setViewportSize( WIDE );
		await expectAnimationShown( page );
		expect( errors ).toEqual( [] );
	} );
} );

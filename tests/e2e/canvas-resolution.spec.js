const { test, expect } = require( '@playwright/test' );

/**
 * Creates a published post containing the given block markup and returns its URL.
 *
 * @param {import('@playwright/test').Page} page    Logged-in page.
 * @param {string}                          title   Post title.
 * @param {string}                          content Block markup.
 * @return {Promise<string>} Post permalink.
 */
async function createPost( page, title, content ) {
	const nonce = await (
		await page.request.get( '/wp-admin/admin-ajax.php?action=rest-nonce' )
	).text();
	const response = await page.request.post( '/?rest_route=/wp/v2/posts', {
		headers: { 'X-WP-Nonce': nonce },
		data: { title, content, status: 'publish' },
	} );
	expect( response.ok() ).toBeTruthy();
	return ( await response.json() ).link;
}

/**
 * Waits for the animation to load.
 *
 * @param {import('@playwright/test').Page} page Page showing a Lottie block.
 */
async function waitForLoad( page ) {
	await page.waitForFunction(
		() => document.querySelector( '[data-lottie]' )?.lottie?.isLoaded,
		null,
		{ polling: 250 }
	);
}

/**
 * Expects the canvas backing store to match its displayed size at the device pixel ratio.
 *
 * @param {import('@playwright/test').Page} page Page showing a Lottie block.
 */
async function expectSharpCanvas( page ) {
	await waitForLoad( page );
	await expect
		.poll( () =>
			page.evaluate( () => {
				const canvas = document.querySelector( '[data-lottie] canvas' );
				const { width } = canvas.getBoundingClientRect();
				return Math.abs(
					canvas.width - Math.round( width * window.devicePixelRatio )
				);
			} )
		)
		.toBeLessThanOrEqual( 1 );
}

test.describe( 'Canvas resolution', () => {
	test.use( {
		deviceScaleFactor: 2,
		viewport: { width: 1280, height: 900 },
	} );

	const posts = {};

	test.beforeAll( async ( { browser }, testInfo ) => {
		const context = await browser.newContext( {
			baseURL: testInfo.project.use.baseURL,
		} );
		const page = await context.newPage();
		await page.goto( '/wp-admin/' );

		// Root-relative so the animation is fetched from the page's own origin.
		const fixtures = '/wp-content/plugins/lottie-lite/tests/e2e/fixtures';
		const lottie = JSON.stringify( {
			breakpoints: [
				{
					file: 0,
					src: `${ fixtures }/thin-stroke.json`,
					minWidth: 0,
					width: 400,
					height: 400,
				},
			],
			trigger: '',
			overlay: false,
			loop: true,
		} );

		posts.image = await createPost(
			page,
			'Lottie resolution: image',
			`<!-- wp:image {"lottie":${ lottie }} --><figure class="wp-block-image"><img src="${ fixtures }/thin-stroke.svg" width="400" height="400" alt=""/></figure><!-- /wp:image -->`
		);
		posts.cover = await createPost(
			page,
			'Lottie resolution: cover',
			`<!-- wp:cover {"url":"${ fixtures }/thin-stroke.svg","dimRatio":0,"minHeight":400,"lottie":${ lottie }} --><div class="wp-block-cover" style="min-height:400px"><span aria-hidden="true" class="wp-block-cover__background has-background-dim-0 has-background-dim"></span><img class="wp-block-cover__image-background" alt="" src="${ fixtures }/thin-stroke.svg" data-object-fit="cover"/><div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p>Cover</p><!-- /wp:paragraph --></div></div><!-- /wp:cover -->`
		);
		await context.close();
	} );

	for ( const block of [ 'image', 'cover' ] ) {
		test( `${ block } block renders at the full device pixel ratio`, async ( {
			page,
		} ) => {
			await page.goto( posts[ block ] );
			await expectSharpCanvas( page );
		} );

		test( `${ block } block redraws when the layout widens`, async ( {
			page,
		} ) => {
			await page.setViewportSize( { width: 320, height: 900 } );
			await page.goto( posts[ block ] );
			await waitForLoad( page );
			await page.setViewportSize( { width: 1280, height: 900 } );
			await expectSharpCanvas( page );
		} );

		test( `${ block } block loads when hidden at first`, async ( {
			page,
		} ) => {
			await page.route( posts[ block ], async ( route ) => {
				const response = await route.fetch();
				const body = ( await response.text() ).replace(
					'</head>',
					'<style id="hide-lottie">[data-lottie]{display:none!important}</style></head>'
				);
				await route.fulfill( { response, body } );
			} );
			await page.goto( posts[ block ] );
			await waitForLoad( page );
			await page.evaluate( () =>
				document.getElementById( 'hide-lottie' ).remove()
			);
			await expectSharpCanvas( page );
		} );
	}
} );

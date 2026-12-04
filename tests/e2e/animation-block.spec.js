const fs = require( 'fs' );
const { execFileSync } = require( 'child_process' );
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );
const { Editor } = require( '@wordpress/e2e-test-utils-playwright' );
const {
	colourAnimation,
	createPosts,
	lottieAttribute,
	waitForPlayers,
} = require( './utils/lottie' );

const LOTTIE_MARKER = 'video/lottie+json';

// An empty zip archive: just the end of central directory record.
const EMPTY_ZIP = Buffer.concat( [
	Buffer.from( [ 0x50, 0x4b, 0x05, 0x06 ] ),
	Buffer.alloc( 18 ),
] );

const PNG_1X1 = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);

/**
 * Block markup for the standalone animation block.
 *
 * @param {Object} lottie The `lottie` block attribute.
 * @param {string} alt    Alternative text.
 * @return {string} Serialized block markup.
 */
function animationBlock( lottie, alt = '' ) {
	return `<!-- wp:lottie-lite/animation ${ JSON.stringify( {
		lottie,
		alt,
	} ) } /-->`;
}

/**
 * Uploads files to the media library through the REST API.
 *
 * @param {import('@playwright/test').Browser} browser Browser to log in with.
 * @param {string}                             baseURL Site URL.
 * @param {Object<string,Object>}              files   Playwright multipart file objects keyed by name.
 * @return {Promise<Object<string,Object>>} REST media responses keyed by name.
 */
async function uploadMedia( browser, baseURL, files ) {
	const context = await browser.newContext( { baseURL } );
	const page = await context.newPage();
	await page.goto( '/wp-admin/' );
	const nonce = await (
		await page.request.get( '/wp-admin/admin-ajax.php?action=rest-nonce' )
	).text();
	const uploaded = {};
	for ( const [ key, file ] of Object.entries( files ) ) {
		const response = await page.request.post( '/?rest_route=/wp/v2/media', {
			headers: { 'X-WP-Nonce': nonce },
			multipart: { file, title: file.title },
		} );
		expect( response.ok() ).toBeTruthy();
		uploaded[ key ] = await response.json();
	}
	await context.close();
	return uploaded;
}

/**
 * Queries the media library as the media modal does.
 *
 * @param {import('@playwright/test').Page} page  Logged in page.
 * @param {string[]}                        types Attachment MIME types to ask for.
 * @return {Promise<number[]>} Ids of the matching attachments.
 */
async function queryAttachments( page, types ) {
	const form = {
		action: 'query-attachments',
		'query[posts_per_page]': '200',
	};
	types.forEach( ( type, i ) => {
		form[ `query[post_mime_type][${ i }]` ] = type;
	} );
	const response = await page.request.post( '/wp-admin/admin-ajax.php', {
		form,
	} );
	expect( response.ok() ).toBeTruthy();
	const { success, data } = await response.json();
	expect( success ).toBe( true );
	return data.map( ( attachment ) => attachment.id );
}

/**
 * Adds CORS headers to the WASM and uploaded animations because the site URL host differs from the test host.
 *
 * @param {import('@playwright/test').Page} page Page to route.
 */
async function allowCrossOriginAssets( page ) {
	await page.route(
		/dotlottie-player\.wasm|\/wp-content\/uploads\//,
		async ( route ) => {
			const response = await route.fetch();
			await route.fulfill( {
				response,
				headers: {
					...response.headers(),
					'Access-Control-Allow-Origin': '*',
				},
			} );
		}
	);
}

/**
 * Opens a new post in the editor with the welcome guide and fullscreen mode off.
 *
 * @param {import('@playwright/test').Page} page Logged in page.
 */
async function openNewPost( page ) {
	await page.goto( '/wp-admin/post-new.php' );
	await page.waitForFunction(
		() => window.wp?.data && window.wp?.blocks?.getBlockType
	);
	await page.evaluate( () => {
		window.wp.data
			.dispatch( 'core/preferences' )
			.set( 'core/edit-post', 'welcomeGuide', false );
		window.wp.data
			.dispatch( 'core/preferences' )
			.set( 'core/edit-post', 'fullscreenMode', false );
	} );

	// The saved preferences can load after the ones set above and show the guide again.
	const guide = page.getByRole( 'dialog', { name: 'Welcome to the editor' } );
	if (
		await guide
			.waitFor( { timeout: 2000 } )
			.then( () => true )
			.catch( () => false )
	) {
		await guide.getByRole( 'button', { name: 'Close' } ).click();
		await expect( guide ).toBeHidden();
	}
}

/**
 * Waits until a preview canvas has drawn at least one non-transparent pixel.
 *
 * @param {import('@playwright/test').Locator} canvas Canvas inside the editor iframe.
 */
async function expectCanvasDrawn( canvas ) {
	await expect( canvas ).toBeVisible();
	await expect
		.poll(
			() =>
				canvas.evaluate( ( element ) => {
					const copy =
						element.ownerDocument.createElement( 'canvas' );
					copy.width = element.width;
					copy.height = element.height;
					const context = copy.getContext( '2d' );
					context.drawImage( element, 0, 0 );
					const { data } = context.getImageData(
						0,
						0,
						copy.width,
						copy.height
					);
					return data.some(
						( value, index ) => index % 4 === 3 && value > 0
					);
				} ),
			{ timeout: 15000 }
		)
		.toBe( true );
}

/**
 * Writes a screenshot when LOTTIE_SCREENSHOTS is set.
 *
 * @param {import('@playwright/test').Page} page Page to capture.
 * @param {string}                          name Output file name.
 */
async function saveScreenshot( page, name ) {
	if ( ! process.env.LOTTIE_SCREENSHOTS ) {
		return;
	}
	const gitDir = execFileSync(
		'git',
		[ 'rev-parse', '--path-format=absolute', '--git-common-dir' ],
		{ cwd: __dirname, encoding: 'utf8' }
	).trim();
	const dir = path.join( gitDir, 'claude-scratch', 'issue-12' );
	fs.mkdirSync( dir, { recursive: true } );
	await page.screenshot( { path: path.join( dir, name ) } );
}

const suffix = Date.now();
const names = {
	lottie: `animation-picker-lottie-${ suffix }`,
	json: `animation-picker-json-${ suffix }`,
	notJson: `animation-picker-not-json-${ suffix }`,
	notZip: `animation-picker-not-zip-${ suffix }`,
	dottedJson: `animation-picker-dotted-json-${ suffix }`,
	dottedZip: `animation-picker-dotted-zip-${ suffix }`,
	notImage: `animation-picker-not-image-${ suffix }`,
};

let links;
let media;

test.beforeAll( async ( { browser }, testInfo ) => {
	const { baseURL } = testInfo.project.use;
	const fixture = ( name ) =>
		fs.readFileSync( path.join( __dirname, 'fixtures', name ) );

	media = await uploadMedia( browser, baseURL, {
		lottie: {
			name: `${ names.lottie }.lottie`,
			title: names.lottie,
			mimeType: 'application/zip',
			buffer: fixture( 'colour-v1.lottie' ),
		},
		json: {
			name: `${ names.json }.json`,
			title: names.json,
			mimeType: 'application/json',
			buffer: fixture( 'thin-stroke.json' ),
		},
		notJson: {
			name: `${ names.notJson }.json`,
			title: names.notJson,
			mimeType: 'application/json',
			buffer: Buffer.from( '{"foo":1}' ),
		},
		notZip: {
			name: `${ names.notZip }.zip`,
			title: names.notZip,
			mimeType: 'application/zip',
			buffer: EMPTY_ZIP,
		},
		dottedJson: {
			name: `${ names.dottedJson }.config.lottie.json`,
			title: names.dottedJson,
			mimeType: 'application/json',
			buffer: Buffer.from( '{"foo":1}' ),
		},
		dottedZip: {
			name: `${ names.dottedZip }.bundle.lottie.zip`,
			title: names.dottedZip,
			mimeType: 'application/zip',
			buffer: EMPTY_ZIP,
		},
		notImage: {
			name: `${ names.notImage }.png`,
			title: names.notImage,
			mimeType: 'image/png',
			buffer: PNG_1X1,
		},
	} );

	const uploadedPath = new URL( media.lottie.source_url ).pathname;

	links = await createPosts( browser, baseURL, {
		'animation-alt': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ) ),
			'A colour fade'
		),
		'animation-decorative': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ) ),
			''
		),
		'animation-server-ratio': animationBlock( {
			...lottieAttribute( uploadedPath ),
			breakpoints: [
				{ file: media.lottie.id, src: uploadedPath, minWidth: 0 },
			],
		} ),
		'animation-empty-breakpoint': animationBlock( {
			...lottieAttribute( colourAnimation( 400, 200 ) ),
			breakpoints: [
				{ src: colourAnimation( 400, 200 ), minWidth: 0 },
				{ file: null, minWidth: 0 },
			],
		} ),
		'animation-wide-only': animationBlock( {
			...lottieAttribute( colourAnimation( 400, 200 ) ),
			breakpoints: [
				{ src: colourAnimation( 400, 200 ), minWidth: 800 },
			],
		} ),
		'animation-wide-only-lazy': `<!-- wp:spacer {"height":"2000px"} -->
<div style="height:2000px" aria-hidden="true" class="wp-block-spacer"></div>
<!-- /wp:spacer -->

${ animationBlock( {
	...lottieAttribute( colourAnimation( 400, 200 ) ),
	breakpoints: [ { src: colourAnimation( 400, 200 ), minWidth: 800 } ],
} ) }`,
		'animation-click-alt': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ), {
				trigger: 'click',
			} ),
			'A colour fade'
		),
		'animation-click-decorative': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ), {
				trigger: 'click',
			} ),
			''
		),
		'animation-reduced-default': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ) )
		),
		'animation-reduced-frame': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ), {
				reducedMotionFallback: 'show-frame',
				reducedMotionFrame: 20,
			} )
		),
		'animation-reduced-frame-past-end': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ), {
				reducedMotionFallback: 'show-frame',
				reducedMotionFrame: 999,
			} )
		),
		'animation-reduced-hide': animationBlock(
			lottieAttribute( colourAnimation( 400, 200 ), {
				reducedMotionFallback: 'hide',
			} )
		),
	} );
} );

test.describe( 'Animation block frontend', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test( 'renders a canvas sized to the animation with alt text as an image role', async ( {
		page,
	} ) => {
		await page.goto( links[ 'animation-alt' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toHaveCount( 1 );
		await expect( wrapper ).toHaveAttribute( 'data-lottie', /.+/ );
		await expect( wrapper.locator( 'canvas' ) ).toHaveCount( 1 );
		await expect( wrapper ).not.toHaveClass( /lottie-img-hidden/ );
		await expect( wrapper ).toHaveAttribute( 'role', 'img' );
		await expect( wrapper ).toHaveAttribute(
			'aria-label',
			'A colour fade'
		);
		await expect( wrapper ).not.toHaveAttribute( 'aria-hidden', /.*/ );

		await expect
			.poll( async () => {
				const box = await wrapper.boundingBox();
				return box.width / box.height;
			} )
			.toBeCloseTo( 2, 1 );
	} );

	test( 'hides a decorative animation from assistive technology', async ( {
		page,
	} ) => {
		await page.goto( links[ 'animation-decorative' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toHaveAttribute( 'aria-hidden', 'true' );
		await expect( wrapper ).not.toHaveAttribute( 'role', /.*/ );
		await expect( wrapper ).not.toHaveAttribute( 'aria-label', /.*/ );
		await expect( wrapper ).not.toHaveClass( /lottie-img-hidden/ );
	} );

	test( 'sets the aspect ratio on the server from the attachment', async ( {
		page,
	} ) => {
		const response = await page.request.get(
			links[ 'animation-server-ratio' ]
		);
		expect( response.ok() ).toBeTruthy();
		const html = await response.text();
		const wrapper = html.match(
			/<div[^>]*class="[^"]*wp-block-lottie-lite-animation[^"]*"[^>]*>/
		);
		expect( wrapper ).not.toBeNull();
		expect( wrapper[ 0 ] ).toContain(
			'--lottie-lite-aspect-ratio:640 / 360'
		);
	} );

	test( 'captures the published block', async ( { page } ) => {
		test.skip(
			! process.env.LOTTIE_SCREENSHOTS,
			'Only runs to capture screenshots.'
		);
		await page.goto( links[ 'animation-alt' ] );
		await waitForPlayers( page );
		await saveScreenshot( page, 'frontend.png' );
	} );
} );

test.describe( 'Animation block breakpoints', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test( 'ignores a breakpoint without an animation', async ( { page } ) => {
		await page.goto( links[ 'animation-empty-breakpoint' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toBeVisible();
		const config = JSON.parse(
			await wrapper.getAttribute( 'data-lottie' )
		);
		expect( config.breakpoints ).toHaveLength( 1 );
	} );

	test( 'hides the block until a breakpoint matches the viewport', async ( {
		page,
	} ) => {
		await page.setViewportSize( { width: 600, height: 900 } );
		await page.goto( links[ 'animation-wide-only' ] );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toBeHidden();
		await expect( wrapper ).toHaveAttribute( 'hidden', /.*/ );

		await page.setViewportSize( { width: 1000, height: 900 } );
		await expect( wrapper ).toBeVisible();
		await waitForPlayers( page );
		await expect( wrapper ).not.toHaveAttribute( 'hidden', /.*/ );
	} );

	test( 'hides a block below the fold without a matching breakpoint at startup', async ( {
		page,
	} ) => {
		await page.setViewportSize( { width: 600, height: 900 } );
		await page.goto( links[ 'animation-wide-only-lazy' ] );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toHaveAttribute( 'hidden', /.*/ );

		await page.setViewportSize( { width: 1000, height: 900 } );
		await expect( wrapper ).not.toHaveAttribute( 'hidden', /.*/ );
		await waitForPlayers( page );
	} );
} );

test.describe( 'Animation block keyboard access', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test( 'plays a click-triggered animation from the keyboard', async ( {
		page,
	} ) => {
		await page.goto( links[ 'animation-click-alt' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toHaveAttribute( 'tabindex', '0' );
		const isPlaying = () =>
			page.evaluate(
				() => document.querySelector( '[data-lottie]' ).lottie.isPlaying
			);
		expect( await isPlaying() ).toBe( false );

		await wrapper.focus();
		await page.keyboard.press( 'Enter' );
		await expect.poll( isPlaying ).toBe( true );
	} );

	test( 'does not make a decorative animation focusable', async ( {
		page,
	} ) => {
		await page.goto( links[ 'animation-click-decorative' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).not.toHaveAttribute( 'tabindex', /.*/ );
	} );
} );

test.describe( 'Animation block reduced motion', () => {
	test.use( { viewport: { width: 1280, height: 900 } } );

	test.beforeEach( async ( { page } ) => {
		await page.emulateMedia( { reducedMotion: 'reduce' } );
	} );

	test( 'shows a paused first frame by default', async ( { page } ) => {
		await page.goto( links[ 'animation-reduced-default' ] );
		await waitForPlayers( page );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toBeVisible();
		await expect( wrapper.locator( 'canvas' ) ).toHaveCount( 1 );
		const state = () =>
			page.evaluate( () => {
				const { lottie } = document.querySelector( '[data-lottie]' );
				return {
					isLoaded: lottie.isLoaded,
					isPlaying: lottie.isPlaying,
					currentFrame: lottie.currentFrame,
				};
			} );
		await expect
			.poll( async () => ( await state() ).isLoaded )
			.toBe( true );
		const { isPlaying, currentFrame } = await state();
		expect( isPlaying ).toBe( false );
		expect( currentFrame ).toBe( 0 );
	} );

	test( 'holds the chosen frame', async ( { page } ) => {
		await page.goto( links[ 'animation-reduced-frame' ] );
		await waitForPlayers( page );

		const state = () =>
			page.evaluate( () => {
				const { lottie } = document.querySelector( '[data-lottie]' );
				return {
					isPlaying: lottie.isPlaying,
					currentFrame: lottie.currentFrame,
				};
			} );
		const before = await state();
		expect( before.isPlaying ).toBe( false );
		expect( before.currentFrame ).toBeGreaterThanOrEqual( 19 );
		expect( before.currentFrame ).toBeLessThanOrEqual( 21 );

		await page.waitForTimeout( 1500 );
		const after = await state();
		expect( after.isPlaying ).toBe( false );
		expect( after.currentFrame ).toBeGreaterThanOrEqual( 19 );
		expect( after.currentFrame ).toBeLessThanOrEqual( 21 );
	} );

	test( 'holds the last frame when the chosen frame is past the end', async ( {
		page,
	} ) => {
		await page.goto( links[ 'animation-reduced-frame-past-end' ] );
		await waitForPlayers( page );

		const { currentFrame, isPlaying, totalFrames } = await page.evaluate(
			() => {
				const { lottie } = document.querySelector( '[data-lottie]' );
				return {
					currentFrame: lottie.currentFrame,
					isPlaying: lottie.isPlaying,
					totalFrames: lottie.totalFrames,
				};
			}
		);
		expect( isPlaying ).toBe( false );
		expect( currentFrame ).toBeGreaterThanOrEqual( totalFrames - 2 );
		expect( currentFrame ).toBeLessThanOrEqual( totalFrames - 1 );
	} );

	test( 'hides the block when the fallback is hide', async ( { page } ) => {
		await page.goto( links[ 'animation-reduced-hide' ] );

		const wrapper = page.locator( '.wp-block-lottie-lite-animation' );
		await expect( wrapper ).toHaveAttribute( 'hidden', /.*/ );
		await expect( wrapper ).toBeHidden();
		await expect( wrapper.locator( 'canvas' ) ).toHaveCount( 0 );
	} );
} );

test.describe( 'Lottie media picker query', () => {
	test( 'limits the Lottie type to Lottie files', async ( { page } ) => {
		await page.goto( '/wp-admin/' );

		const ids = await queryAttachments( page, [
			'application/json',
			'application/zip',
			LOTTIE_MARKER,
		] );
		expect( ids ).toContain( media.lottie.id );
		expect( ids ).toContain( media.json.id );
		expect( ids ).not.toContain( media.notJson.id );
		expect( ids ).not.toContain( media.notZip.id );
		expect( ids ).not.toContain( media.dottedJson.id );
		expect( ids ).not.toContain( media.dottedZip.id );
		expect( ids ).not.toContain( media.notImage.id );
	} );

	test( 'leaves queries without the Lottie type alone', async ( {
		page,
	} ) => {
		await page.goto( '/wp-admin/' );

		const ids = await queryAttachments( page, [
			'application/json',
			'application/zip',
		] );
		expect( ids ).toContain( media.lottie.id );
		expect( ids ).toContain( media.json.id );
		expect( ids ).toContain( media.notJson.id );
		expect( ids ).toContain( media.notZip.id );
		expect( ids ).toContain( media.dottedJson.id );
		expect( ids ).toContain( media.dottedZip.id );
	} );
} );

test.describe( 'Animation block editor', () => {
	// The editor sends REST requests to the site URL host, so the tests must use it to stay same-origin.
	test.use( {
		baseURL: ( process.env.WP_BASE_URL || 'http://localhost:9400' ).replace(
			'//localhost',
			'//127.0.0.1'
		),
		editor: async ( { page }, use ) => {
			await use( new Editor( { page } ) );
		},
	} );

	test( 'picks a Lottie animation from the media library', async ( {
		page,
		editor,
	} ) => {
		await allowCrossOriginAssets( page );
		await openNewPost( page );

		await editor.insertBlock( { name: 'lottie-lite/animation' } );

		const block = editor.canvas.locator(
			'[data-type="lottie-lite/animation"]'
		);
		await expect( block ).toContainText( 'Lottie Animation' );
		await block.getByRole( 'button', { name: 'Media Library' } ).click();

		const modal = page.locator( '.media-modal' );
		const attachments = modal.locator( '.attachments .attachment' );
		await expect( modal ).toBeVisible();
		await expect( modal.locator( '.spinner.is-active' ) ).toHaveCount( 0 );
		await expect( attachments.first() ).toBeVisible();

		const item = ( name ) =>
			modal.locator( `.attachments .attachment[aria-label="${ name }"]` );
		await expect( item( names.lottie ) ).toHaveCount( 1 );
		await expect( item( names.json ) ).toHaveCount( 1 );
		await expect( item( names.notJson ) ).toHaveCount( 0 );
		await expect( item( names.notZip ) ).toHaveCount( 0 );
		await expect( item( names.notImage ) ).toHaveCount( 0 );

		await item( names.lottie ).click();
		await modal.locator( '.media-button-select' ).click();
		await expect( modal ).toBeHidden();

		await expectCanvasDrawn(
			editor.canvas.locator( '.wp-block-lottie-lite-animation canvas' )
		);
	} );

	test( 'uploads Lottie files through the block placeholder', async ( {
		page,
		editor,
	} ) => {
		await allowCrossOriginAssets( page );
		await openNewPost( page );

		const savedBreakpoint = ( index ) =>
			page.evaluate(
				( i ) =>
					window.wp.data.select( 'core/block-editor' ).getBlocks()[
						i
					]?.attributes.lottie?.breakpoints?.[ 0 ],
				index
			);

		const uploads = [ 'colour-v1.lottie', 'thin-stroke.json' ];
		for ( const [ index, fixture ] of uploads.entries() ) {
			await editor.insertBlock( { name: 'lottie-lite/animation' } );

			const block = editor.canvas
				.locator( '[data-type="lottie-lite/animation"]' )
				.nth( index );
			await expect( block ).toContainText( 'Lottie Animation' );
			await block
				.locator( 'input[type="file"]' )
				.setInputFiles( path.join( __dirname, 'fixtures', fixture ) );

			await expectCanvasDrawn( block.locator( 'canvas' ) );

			await expect
				.poll( async () => ( await savedBreakpoint( index ) )?.src )
				.toMatch( /^https?:\/\/.+\/wp-content\/uploads\// );
			const breakpoint = await savedBreakpoint( index );
			expect( breakpoint.src.startsWith( 'blob:' ) ).toBe( false );
			expect( breakpoint.file ).toBeGreaterThan( 0 );
		}
	} );

	test( 'chooses the frame shown under reduced motion', async ( {
		page,
		editor,
	} ) => {
		await page.setViewportSize( { width: 1440, height: 900 } );
		await allowCrossOriginAssets( page );
		await openNewPost( page );

		await editor.insertBlock( { name: 'lottie-lite/animation' } );
		const block = editor.canvas.locator(
			'[data-type="lottie-lite/animation"]'
		);
		await block
			.locator( 'input[type="file"]' )
			.setInputFiles(
				path.join( __dirname, 'fixtures', 'colour-v1.lottie' )
			);
		await expectCanvasDrawn( block.locator( 'canvas' ) );

		await editor.openDocumentSettingsSidebar();
		await editor.selectBlocks( block );
		const blockTab = page.getByRole( 'tab', {
			name: 'Block',
			exact: true,
		} );
		if ( await blockTab.count() ) {
			await blockTab.click();
		}
		const sidebar = page.locator( '.interface-complementary-area' );
		const panel = sidebar.getByRole( 'button', {
			name: 'Lottie Animation',
		} );
		// The open panels are remembered in the user's preferences, so leave the panel as it was found.
		const openedPanel =
			( await panel.getAttribute( 'aria-expanded' ) ) === 'false';
		if ( openedPanel ) {
			await panel.click();
		}

		await expect( sidebar.getByLabel( 'Frame' ) ).toHaveCount( 0 );
		await sidebar
			.getByLabel( 'Reduced motion fallback' )
			.selectOption( 'show-frame' );

		const frameInput = sidebar.getByRole( 'spinbutton', { name: 'Frame' } );
		await expect( frameInput ).toBeVisible();
		const max = Number( await frameInput.getAttribute( 'max' ) );
		expect( max ).toBeGreaterThan( 1 );

		const previewCanvas = sidebar.locator( 'canvas' ).first();
		await expectCanvasDrawn( previewCanvas );
		const centreColour = ( canvas ) =>
			canvas.evaluate( ( element ) => {
				const copy = element.ownerDocument.createElement( 'canvas' );
				copy.width = element.width;
				copy.height = element.height;
				const context = copy.getContext( '2d' );
				context.drawImage( element, 0, 0 );
				return [
					...context.getImageData(
						Math.floor( element.width / 2 ),
						Math.floor( element.height / 2 ),
						1,
						1
					).data,
				];
			} );
		const previewColour = () => centreColour( previewCanvas );
		const distinctColours = async ( canvas ) => {
			const seen = new Set();
			for ( let i = 0; i < 6; i++ ) {
				seen.add( ( await centreColour( canvas ) ).join() );
				await page.waitForTimeout( 100 );
			}
			return seen.size;
		};
		const savedLottie = () =>
			page.evaluate(
				() =>
					window.wp.data
						.select( 'core/block-editor' )
						.getBlocks()[ 0 ].attributes.lottie
			);

		// The animation fades from red to blue, so the colour tells which frame is shown.
		await frameInput.fill( String( max ) );
		await expect
			.poll( async () => {
				const [ r, , b ] = await previewColour();
				return b > 200 && r < 60;
			} )
			.toBe( true );
		await frameInput.fill( '0' );
		await expect
			.poll( async () => {
				const [ r, , b ] = await previewColour();
				return r > 200 && b < 60;
			} )
			.toBe( true );

		await frameInput.fill( String( max ) );
		await expect
			.poll( async () => ( await savedLottie() ).reducedMotionFrame )
			.toBe( max );
		const saved = await savedLottie();
		expect( saved.reducedMotionFallback ).toBe( 'show-frame' );

		// The preview is paused: its colour holds still.
		const held = await previewColour();
		await page.waitForTimeout( 500 );
		expect( await previewColour() ).toEqual( held );

		// The editor canvas keeps animating.
		await expect
			.poll( () => distinctColours( block.locator( 'canvas' ) ), {
				timeout: 10000,
			} )
			.toBeGreaterThan( 1 );

		// Another option brings the Frame control back down and the preview plays again.
		await sidebar
			.getByLabel( 'Reduced motion fallback' )
			.selectOption( 'show-first-frame' );
		await expect( frameInput ).toHaveCount( 0 );
		await expect
			.poll( () => distinctColours( previewCanvas ), { timeout: 10000 } )
			.toBeGreaterThan( 1 );

		if ( openedPanel ) {
			await panel.click();
		}
	} );

	test( 'previews the animation and offers the frame control to a user who cannot upload files', async ( {
		browser,
		baseURL,
	} ) => {
		const username = `lottie-contributor-${ suffix }`;
		const password = `Pw-${ suffix }-x!`;

		const adminContext = await browser.newContext( { baseURL } );
		const adminPage = await adminContext.newPage();
		await adminPage.goto( '/wp-admin/' );
		const nonce = await (
			await adminPage.request.get(
				'/wp-admin/admin-ajax.php?action=rest-nonce'
			)
		).text();
		const created = await adminPage.request.post(
			'/?rest_route=/wp/v2/users',
			{
				headers: { 'X-WP-Nonce': nonce },
				data: {
					username,
					email: `${ username }@example.com`,
					password,
					roles: [ 'contributor' ],
				},
			}
		);
		expect( created.ok() ).toBeTruthy();
		const userId = ( await created.json() ).id;

		const context = await browser.newContext( {
			baseURL,
			viewport: { width: 1440, height: 900 },
		} );
		try {
			// Stops the Playground from logging this session in as the admin.
			await context.addCookies( [
				{
					name: 'playground_auto_login_already_happened',
					value: '1',
					url: baseURL,
				},
			] );
			const page = await context.newPage();
			await page.goto( '/wp-login.php' );
			await page.locator( '#user_login' ).fill( username );
			await page.locator( '#user_pass' ).fill( password );
			await page.locator( '#wp-submit' ).click();
			await page.waitForURL( /wp-admin/ );

			await allowCrossOriginAssets( page );
			await openNewPost( page );
			await expect
				.poll( () =>
					page.evaluate( () =>
						window.wp.data
							.select( 'core' )
							.canUser( 'create', 'media' )
					)
				)
				.toBe( false );

			const editor = new Editor( { page } );
			await editor.insertBlock( {
				name: 'lottie-lite/animation',
				attributes: {
					lottie: lottieAttribute( media.lottie.source_url, {
						breakpoints: [
							{
								file: media.lottie.id,
								src: media.lottie.source_url,
								minWidth: 0,
							},
						],
					} ),
				},
			} );
			const block = editor.canvas.locator(
				'[data-type="lottie-lite/animation"]'
			);
			await expectCanvasDrawn( block.locator( 'canvas' ) );

			await editor.openDocumentSettingsSidebar();
			await editor.selectBlocks( block );
			const blockTab = page.getByRole( 'tab', {
				name: 'Block',
				exact: true,
			} );
			if ( await blockTab.count() ) {
				await blockTab.click();
			}
			const sidebar = page.locator( '.interface-complementary-area' );
			const panel = sidebar.getByRole( 'button', {
				name: 'Lottie Animation',
			} );
			if ( ( await panel.getAttribute( 'aria-expanded' ) ) === 'false' ) {
				await panel.click();
			}

			await sidebar
				.getByLabel( 'Reduced motion fallback' )
				.selectOption( 'show-frame' );

			await expectCanvasDrawn( sidebar.locator( 'canvas' ).first() );
			await expect(
				sidebar.getByRole( 'spinbutton', { name: 'Frame' } )
			).toBeVisible();
			await expect(
				sidebar.getByRole( 'button', { name: 'Select Animation' } )
			).toHaveCount( 0 );
		} finally {
			await context.close();
			await adminPage.request.delete(
				`/?rest_route=/wp/v2/users/${ userId }&force=true&reassign=1`,
				{ headers: { 'X-WP-Nonce': nonce } }
			);
			await adminContext.close();
		}
	} );

	test( 'shows the animation settings for a selected block', async ( {
		page,
		editor,
	} ) => {
		test.skip(
			! process.env.LOTTIE_SCREENSHOTS,
			'Only runs to capture screenshots.'
		);
		await page.setViewportSize( { width: 1440, height: 900 } );
		await allowCrossOriginAssets( page );
		await openNewPost( page );

		await editor.insertBlock( { name: 'lottie-lite/animation' } );
		const block = editor.canvas.locator(
			'[data-type="lottie-lite/animation"]'
		);
		await block
			.locator( 'input[type="file"]' )
			.setInputFiles(
				path.join( __dirname, 'fixtures', 'colour-v1.lottie' )
			);
		await expectCanvasDrawn( block.locator( 'canvas' ) );

		await editor.openDocumentSettingsSidebar();
		await editor.selectBlocks( block );
		const blockTab = page.getByRole( 'tab', {
			name: 'Block',
			exact: true,
		} );
		if ( await blockTab.count() ) {
			await blockTab.click();
		}
		await expect(
			page
				.locator( '.interface-complementary-area' )
				.getByRole( 'button', { name: 'Lottie Animation' } )
		).toBeVisible();
		await saveScreenshot( page, 'editor.png' );
	} );
} );

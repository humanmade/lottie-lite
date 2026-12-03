const fs = require( 'fs' );
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );

const fixtures = [
	{ name: 'colour-v1.lottie', width: 640, height: 360 },
	{ name: 'colour-v2.lottie', width: 360, height: 640 },
];

test.describe( 'Lottie upload', () => {
	for ( const { name, width, height } of fixtures ) {
		test( `stores the animation size of ${ name }`, async ( { page } ) => {
			await page.goto( '/wp-admin/' );
			const nonce = await (
				await page.request.get(
					'/wp-admin/admin-ajax.php?action=rest-nonce'
				)
			).text();

			const response = await page.request.post(
				'/?rest_route=/wp/v2/media',
				{
					headers: { 'X-WP-Nonce': nonce },
					multipart: {
						file: {
							name,
							mimeType: 'application/zip',
							buffer: fs.readFileSync(
								path.join( __dirname, 'fixtures', name )
							),
						},
					},
				}
			);
			expect( response.ok() ).toBeTruthy();

			const { media_details: details } = await response.json();
			expect( details.width ).toBe( width );
			expect( details.height ).toBe( height );
		} );
	}
} );

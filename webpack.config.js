const crypto = require( 'crypto' );
const CopyPlugin = require( 'copy-webpack-plugin' );
const defaultConfig = require( '@wordpress/scripts/config/webpack.config' );

const wasmFile = require.resolve(
	'@lottiefiles/dotlottie-web/dotlottie-player.wasm'
);

module.exports = {
	...defaultConfig,
	plugins: [
		...defaultConfig.plugins,
		new CopyPlugin( {
			patterns: [
				{
					from: wasmFile,
					to: 'dotlottie-player.wasm',
				},
				{
					from: wasmFile,
					to: 'dotlottie-player.asset.php',
					transform: ( content ) => {
						const version = crypto
							.createHash( 'md5' )
							.update( content )
							.digest( 'hex' )
							.slice( 0, 20 );
						return `<?php return array('version' => '${ version }');\n`;
					},
				},
			],
		} ),
	],
};

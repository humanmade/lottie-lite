import './utils/wasm';

import { __ } from '@wordpress/i18n';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody } from '@wordpress/components';
import { addFilter } from '@wordpress/hooks';
import LottieLogo from '../assets/lottie-logo.png';

import { LottieSettings } from './animation/settings';
import './animation';

import './editor.css';

const SUPPORTED_BLOCKS = [ 'core/image', 'core/cover', 'core/media-text' ];

function LottieAnimationPanel( BlockEdit ) {
	return ( props ) => {
		const { attributes, name, setAttributes } = props;

		if ( SUPPORTED_BLOCKS.indexOf( name ) < 0 ) {
			return <BlockEdit { ...props } />;
		}

		const { lottie } = attributes;

		return (
			<>
				<BlockEdit { ...props } />
				<InspectorControls>
					<PanelBody
						title={ __( 'Lottie Animation', 'lottie-lite' ) }
						initialOpen={ !! lottie?.breakpoints?.length }
						icon={
							<img
								alt={ __( 'Lottie Logo', 'lottie-lite' ) }
								src={ LottieLogo }
								style={ { width: '1.1em', height: '1.1em' } }
							/>
						}
					>
						<LottieSettings
							lottie={ lottie }
							onChange={ ( next ) =>
								setAttributes( { lottie: next } )
							}
							blockName={ name }
						/>
					</PanelBody>
				</InspectorControls>
			</>
		);
	};
}

addFilter(
	'editor.BlockEdit',
	'lottie-lite/animation-panel',
	LottieAnimationPanel
);

function addAttribute( settings ) {
	if ( SUPPORTED_BLOCKS.indexOf( settings.name ) < 0 ) {
		return settings;
	}

	return {
		...settings,
		attributes: {
			...settings.attributes,
			lottie: {
				type: 'object',
				properties: {
					breakpoints: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								file: {
									type: 'number',
									description: 'The Lottie file ID',
								},
								src: {
									type: 'string',
									description: 'The Lottie file URL',
								},
								minWidth: {
									type: 'number',
									description:
										'The size at which to stop showing animation',
									default: 0,
								},
							},
						},
					},
					trigger: {
						type: 'string',
						enum: [ '', 'click', 'hover' ],
						default: '',
					},
					overlay: {
						type: 'bool',
						default: false,
					},
					fit: {
						type: 'string',
						enum: [ 'contain', 'cover' ],
						description: 'How the animation fits its box',
					},
					loop: {
						type: 'bool',
						default: true,
					},
					reducedMotionFallback: {
						type: 'string',
						enum: [
							'no-change',
							'show-first-frame',
							'show-last-frame',
							'show-frame',
							'hide',
						],
						default: 'hide',
						description:
							'Fallback for prefers-reduced-motion users',
					},
					reducedMotionFrame: {
						type: 'number',
						description:
							'Frame shown when the reduced motion fallback is show-frame',
					},
				},
			},
			lottieFile: {
				type: 'number',
			},
		},
	};
}

addFilter(
	'blocks.registerBlockType',
	'lottie-lite/add-attribute',
	addAttribute
);

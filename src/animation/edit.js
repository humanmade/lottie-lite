import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import {
	BlockControls,
	BlockIcon,
	InspectorControls,
	MediaPlaceholder,
	MediaReplaceFlow,
	useBlockProps,
} from '@wordpress/block-editor';
import { PanelBody, TextareaControl } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { store as noticesStore } from '@wordpress/notices';
import { isBlobURL } from '@wordpress/blob';

import { LOTTIE_ACCEPT, LOTTIE_ALLOWED_TYPES } from '../utils/media';
import { useDotLottie } from '../utils/use-dot-lottie';
import { LottieSettings } from './settings';
import { LottieIcon } from './icon';

const BLOCK_NAME = 'lottie-lite/animation';

function Preview( { src, fit, bounce } ) {
	const [ ratio, setRatio ] = useState( null );
	const containerRef = useDotLottie( {
		src,
		fit,
		bounce,
		onLoad: ( player ) => {
			const { width, height } = player.animationSize();
			setRatio(
				width > 0 && height > 0 ? `${ width } / ${ height }` : null
			);
		},
	} );
	const blockProps = useBlockProps( {
		style: ratio ? { '--lottie-lite-aspect-ratio': ratio } : undefined,
	} );

	return (
		<div { ...blockProps }>
			<div ref={ containerRef } />
		</div>
	);
}

function Placeholder( { onSelect, onError } ) {
	return (
		<div { ...useBlockProps() }>
			<MediaPlaceholder
				icon={ <BlockIcon icon={ LottieIcon } /> }
				labels={ {
					title: __( 'Lottie Animation', 'lottie-lite' ),
					instructions: __(
						'Upload a .json or .lottie file, or pick one from your media library.',
						'lottie-lite'
					),
				} }
				accept={ LOTTIE_ACCEPT }
				allowedTypes={ LOTTIE_ALLOWED_TYPES }
				onSelect={ onSelect }
				onError={ onError }
			/>
		</div>
	);
}

export default function Edit( { attributes, setAttributes } ) {
	const { lottie, alt } = attributes;
	const { createErrorNotice } = useDispatch( noticesStore );

	const breakpoints = lottie?.breakpoints || [];
	const sorted = [ ...breakpoints ].sort(
		( a, b ) => ( a.minWidth || 0 ) - ( b.minWidth || 0 )
	);
	const main = sorted[ 0 ];
	// The preview shows the smallest breakpoint that has an animation.
	const previewed = sorted.find( ( breakpoint ) => breakpoint.src );
	const hasAnimation = !! previewed;

	function onSelect( media ) {
		if ( ! media?.id || isBlobURL( media.url ) ) {
			return;
		}

		const selected = { file: media.id, src: media.url };
		const target = previewed || main;
		const nextBreakpoints = target
			? breakpoints.map( ( breakpoint ) =>
					breakpoint === target
						? { ...breakpoint, ...selected }
						: breakpoint
			  )
			: [ { ...selected, minWidth: 0 } ];

		setAttributes( {
			lottie: { ...lottie, breakpoints: nextBreakpoints },
		} );
	}

	function onError( message ) {
		createErrorNotice( message, { type: 'snackbar' } );
	}

	if ( ! hasAnimation ) {
		return <Placeholder onSelect={ onSelect } onError={ onError } />;
	}

	return (
		<>
			<BlockControls group="other">
				<MediaReplaceFlow
					mediaId={ previewed.file }
					mediaURL={ previewed.src }
					allowedTypes={ LOTTIE_ALLOWED_TYPES }
					accept={ LOTTIE_ACCEPT }
					onSelect={ onSelect }
					onError={ onError }
					name={ __( 'Replace', 'lottie-lite' ) }
				/>
			</BlockControls>
			<InspectorControls>
				<PanelBody title={ __( 'Lottie Animation', 'lottie-lite' ) }>
					<LottieSettings
						lottie={ lottie }
						onChange={ ( next ) =>
							setAttributes( { lottie: next } )
						}
						blockName={ BLOCK_NAME }
					/>
					<TextareaControl
						label={ __( 'Alternative text', 'lottie-lite' ) }
						value={ alt }
						onChange={ ( value ) =>
							setAttributes( { alt: value } )
						}
						help={ __(
							"Describe the animation for people who can't see it. Leave empty if it is decorative.",
							'lottie-lite'
						) }
						__nextHasNoMarginBottom
					/>
				</PanelBody>
			</InspectorControls>
			<Preview
				src={ previewed.src }
				fit={ lottie?.fit || 'contain' }
				bounce={ lottie?.bounce ?? false }
			/>
		</>
	);
}

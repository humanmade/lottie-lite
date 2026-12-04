import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { MediaUpload, MediaUploadCheck } from '@wordpress/block-editor';
import {
	Button,
	PanelRow,
	RangeControl,
	SelectControl,
	ToggleControl,
} from '@wordpress/components';

import { LOTTIE_ALLOWED_TYPES } from '../utils/media';
import { useDotLottie } from '../utils/use-dot-lottie';

function Animation( { src, frame, onLoad } ) {
	const containerRef = useDotLottie( {
		src,
		frame,
		onLoad,
		style: { aspectRatio: '4/3', width: '100%', height: 'auto' },
	} );

	if ( ! src ) {
		return null;
	}

	return <div ref={ containerRef } />;
}

/**
 * Lottie controls shared by every block that supports animations.
 *
 * @param {Object}   props
 * @param {Object}   props.lottie    The block's `lottie` attribute.
 * @param {Function} props.onChange  Called with the whole updated `lottie` object.
 * @param {string}   props.blockName Name of the block being edited.
 */
export function LottieSettings( { lottie, onChange, blockName } ) {
	const isAnimationBlock = blockName === 'lottie-lite/animation';
	const breakpoints = lottie?.breakpoints || [];

	const update = ( changes ) => onChange( { ...lottie, ...changes } );

	// The first animation with a file is the one whose length sets the frame slider's range.
	const previewSrc = breakpoints.find(
		( breakpoint ) => breakpoint.src
	)?.src;
	const [ preview, setPreview ] = useState( null );
	const totalFrames =
		preview && preview.src === previewSrc ? preview.totalFrames : 0;
	const showsFrame = lottie?.reducedMotionFallback === 'show-frame';
	const stillFrame = showsFrame ? lottie.reducedMotionFrame ?? 0 : undefined;

	const updateBreakpoint = ( index, changes ) =>
		update( {
			breakpoints: breakpoints.map( ( breakpoint, i ) =>
				i === index ? { ...breakpoint, ...changes } : breakpoint
			),
		} );

	return (
		<>
			<SelectControl
				label={ __( 'Interaction', 'lottie-lite' ) }
				value={ lottie?.trigger || '' }
				options={ [
					{
						label: __( 'Autoplay', 'lottie-lite' ),
						value: '',
					},
					{
						label: __( 'Hover', 'lottie-lite' ),
						value: 'hover',
					},
					{
						label: __( 'Click', 'lottie-lite' ),
						value: 'click',
					},
				] }
				onChange={ ( value ) => update( { trigger: value } ) }
			/>
			<SelectControl
				label={ __( 'Reduced motion fallback', 'lottie-lite' ) }
				value={
					lottie?.reducedMotionFallback ||
					( isAnimationBlock ? 'show-first-frame' : 'hide' )
				}
				options={ [
					{
						label: __(
							'No change (always show animation)',
							'lottie-lite'
						),
						value: 'no-change',
					},
					{
						label: __( 'Show first frame (static)', 'lottie-lite' ),
						value: 'show-first-frame',
					},
					{
						label: __( 'Show last frame (static)', 'lottie-lite' ),
						value: 'show-last-frame',
					},
					{
						label: __(
							'Show a chosen frame (static)',
							'lottie-lite'
						),
						value: 'show-frame',
					},
					{
						label: isAnimationBlock
							? __( 'Hide animation', 'lottie-lite' )
							: __(
									'Hide animation (show image only)',
									'lottie-lite'
							  ),
						value: 'hide',
					},
				] }
				onChange={ ( value ) =>
					update( { reducedMotionFallback: value } )
				}
				help={ __(
					'Fallback for users with "prefers-reduced-motion" enabled.',
					'lottie-lite'
				) }
			/>
			{ showsFrame && totalFrames > 0 && (
				<RangeControl
					label={ __( 'Frame', 'lottie-lite' ) }
					value={ lottie.reducedMotionFrame ?? 0 }
					min={ 0 }
					max={ totalFrames - 1 }
					step={ 1 }
					onChange={ ( value ) =>
						update( { reducedMotionFrame: value ?? 0 } )
					}
					help={ __(
						'The frame shown instead of the animation.',
						'lottie-lite'
					) }
					__nextHasNoMarginBottom
				/>
			) }
			{ ! isAnimationBlock && (
				<ToggleControl
					label={ __( 'Overlay', 'lottie-lite' ) }
					checked={ lottie?.overlay }
					defaultChecked={ false }
					onChange={ ( value ) => update( { overlay: value } ) }
					help={
						lottie?.overlay
							? __(
									'Animation will be overlaid on the image',
									'lottie-lite'
							  )
							: __(
									'The image will be replaced by the animation',
									'lottie-lite'
							  )
					}
				/>
			) }
			<SelectControl
				label={ __( 'Fit', 'lottie-lite' ) }
				value={
					lottie?.fit ||
					( blockName === 'core/cover' ? 'cover' : 'contain' )
				}
				options={ [
					{
						label: __( 'Show whole animation', 'lottie-lite' ),
						value: 'contain',
					},
					{
						label: __( 'Fill, may crop', 'lottie-lite' ),
						value: 'cover',
					},
				] }
				onChange={ ( value ) => update( { fit: value } ) }
				help={ __(
					'Fill crops the animation to cover the whole area, like a cropped image.',
					'lottie-lite'
				) }
			/>
			{ lottie?.trigger !== 'hover' && (
				<ToggleControl
					label={ __( 'Loop', 'lottie-lite' ) }
					help={
						lottie?.loop ?? true
							? __(
									'The animation will loop continuously',
									'lottie-lite'
							  )
							: __(
									'The animation will play only once',
									'lottie-lite'
							  )
					}
					checked={ lottie?.loop ?? true }
					defaultChecked={ true }
					onChange={ ( value ) => update( { loop: value } ) }
				/>
			) }
			{ lottie?.trigger !== 'hover' && (
				<ToggleControl
					label={ __( 'Bounce', 'lottie-lite' ) }
					help={
						lottie?.bounce ?? false
							? __(
									'The animation will play in reverse once it reaches the end',
									'lottie-lite'
							  )
							: __(
									'The animation will stop once it reaches the end',
									'lottie-lite'
							  )
					}
					checked={ lottie?.bounce ?? false }
					defaultChecked={ false }
					onChange={ ( value ) => update( { bounce: value } ) }
				/>
			) }
			{ breakpoints.map( ( breakpoint, index ) => (
				<div
					key={ `lottie-lite-bp-${ index }` }
					className="lottie-lite__panel"
				>
					<PanelRow>
						<label
							className="lottie-lite__label"
							htmlFor={ `lottie-lite-bp-${ index }` }
						>
							{ sprintf(
								/* translators: %d replaced with current input number value */
								__( 'Breakpoint: Above %dpx', 'lottie-lite' ),
								breakpoint.minWidth || 0
							) }
						</label>
						<Button
							variant="tertiary"
							icon="trash"
							iconSize={ 14 }
							id={ `lottie-lite-bp-${ index }` }
							title={ __( 'Remove Breakpoint', 'lottie-lite' ) }
							size="small"
							isDestructive
							onClick={ () =>
								update( {
									breakpoints: breakpoints.filter(
										( _, i ) => i !== index
									),
								} )
							}
						/>
					</PanelRow>
					<div style={ { marginBlockEnd: '1rem' } }>
						<Animation
							src={ breakpoint.src }
							frame={ stillFrame }
							onLoad={
								breakpoint.src === previewSrc
									? ( player ) =>
											setPreview( {
												src: previewSrc,
												totalFrames: player.totalFrames,
											} )
									: undefined
							}
						/>
						<MediaUploadCheck>
							<MediaUpload
								onSelect={ ( media ) =>
									updateBreakpoint( index, {
										file: media.id,
										src: media.url,
									} )
								}
								allowedTypes={ LOTTIE_ALLOWED_TYPES }
								value={ breakpoint.file }
								render={ ( { open } ) => (
									<Button
										onClick={ open }
										variant="secondary"
									>
										{ __(
											'Select Animation',
											'lottie-lite'
										) }
									</Button>
								) }
							/>
						</MediaUploadCheck>
					</div>
					<RangeControl
						value={ breakpoint.minWidth || 0 }
						max={ 2400 }
						min={ 0 }
						onChange={ ( value ) =>
							updateBreakpoint( index, { minWidth: value } )
						}
						__nextHasNoMarginBottom
					/>
				</div>
			) ) }
			<Button
				variant="primary"
				onClick={ () =>
					update( {
						breakpoints: [
							...breakpoints,
							{ file: null, minWidth: 0 },
						],
					} )
				}
			>
				{ __( 'Add Animation / Breakpoint', 'lottie-lite' ) }
			</Button>
		</>
	);
}

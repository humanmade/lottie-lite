import { registerBlockType } from '@wordpress/blocks';

import metadata from './block.json';
import Edit from './edit';
import { LottieIcon } from './icon';

registerBlockType( metadata, {
	icon: LottieIcon,
	edit: Edit,
	save: () => null,
} );

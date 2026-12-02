import { DotLottie } from '@lottiefiles/dotlottie-web';

if (
	typeof window.lottieLiteWasmUrl === 'string' &&
	window.lottieLiteWasmUrl !== ''
) {
	DotLottie.setWasmUrl( window.lottieLiteWasmUrl );
}

import * as zxing from '@zxing/library';

// The browser uses ZXing's ESM build. Node exposes its CommonJS entry as a default export.
const commonJsExports = Reflect.get(zxing, 'default') as typeof zxing | undefined;
const { BarcodeFormat, BinaryBitmap, DecodeHintType, GlobalHistogramBinarizer, MultiFormatOneDReader,
  NotFoundException, RGBLuminanceSource } = commonJsExports ?? zxing;

const productFormats = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A];

export function createProductBarcodeDecoder() {
  const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, productFormats]]);
  const reader = new MultiFormatOneDReader(hints);
  return (grayscale: Uint8ClampedArray, width: number, height: number): string | null => {
    const bitmap = new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(grayscale, width, height)));
    try {
      const result = reader.decode(bitmap, hints);
      return productFormats.includes(result.getBarcodeFormat()) ? result.getText() : null;
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  };
}

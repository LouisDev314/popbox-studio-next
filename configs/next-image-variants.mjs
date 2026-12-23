// Images Free resizes 5,000 image and width pairs a month. Every width here multiplies
// the catalog, so keep the list short.
/** @type {Required<Pick<NonNullable<import('next').NextConfig['images']>, 'deviceSizes' | 'formats' | 'imageSizes' | 'qualities'>>} */
export const nextImageVariants = {
  deviceSizes: [414, 640, 828, 1024, 1280, 1920],
  formats: ['image/webp'],
  imageSizes: [32, 64, 128, 256],
  qualities: [75],
};

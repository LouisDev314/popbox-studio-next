/** @type {Required<Pick<NonNullable<import('next').NextConfig['images']>, 'deviceSizes' | 'formats' | 'imageSizes' | 'qualities'>>} */
export const nextImageVariants = {
  deviceSizes: [414, 640, 768, 828, 1024, 1280, 1536, 1920],
  formats: ['image/webp'],
  imageSizes: [32, 48, 64, 96, 128, 256],
  qualities: [75],
};

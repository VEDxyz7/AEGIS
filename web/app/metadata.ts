import type { Metadata } from 'next';

export const HOME_TITLE = 'AEGIS | One shared limit. No shared records.';

/**
 * The title, the description and the picture that a shared link shows. No website address stands in the code.
 * Vercel gives it in VERCEL_PROJECT_PRODUCTION_URL while it builds. Without it, for example on this computer, the tags have no picture, because a picture needs a full address.
 */
export function pageMetadata(title: string, description: string, hidden = false): Metadata {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const images = host ? [{ url: '/brand/share.jpg', width: 1200, height: 630, alt: 'One shared limit. No shared records. A cloud of blocks above the heading, and the AEGIS logo.' }] : undefined;
  return { title, description, robots: hidden ? { index: false } : undefined, metadataBase: host ? new URL(`https://${host}`) : undefined,
    icons: { icon: { url: '/brand/aegis-mark.svg', type: 'image/svg+xml' }, apple: { url: '/brand/apple-icon.png', sizes: '180x180' } },
    openGraph: { type: 'website', siteName: 'AEGIS', title, description, images }, twitter: { card: 'summary_large_image', title, description, images } };
}

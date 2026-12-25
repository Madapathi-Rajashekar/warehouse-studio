import '@fontsource-variable/figtree';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { PRODUCT } from '@/config';

export const metadata: Metadata = {
  title: PRODUCT.name,
  description: 'Draw a warehouse in 2D and 3D, then see its capacity, staffing, throughput and cost.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-GB"><body>{children}</body></html>;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'export',
  images: { unoptimized: true },
  // The floating dev badge sits on top of the metrics bar.
  devIndicators: false,
  // Konva ships a Node build that requires the native `canvas` package; the app only runs Konva in the browser.
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, canvas: false };
    return config;
  },
};
export default nextConfig;

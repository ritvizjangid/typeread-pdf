/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    config.resolve.alias.canvas = false; // pdfjs optional dep, not needed in browser
    return config;
  },
};
export default nextConfig;

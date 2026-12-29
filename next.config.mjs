const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export function backendRewrites(env = process.env) {
  if (env.AGENCY_FE_ENABLE_BACKEND_REWRITE !== 'true') {
    return [];
  }

  const agencyInternalApiBaseUrl =
    env.AGENCY_INTERNAL_API_BASE_URL || 'http://127.0.0.1:8000';

  return [
    {
      source: '/backend/:path*',
      destination: `${agencyInternalApiBaseUrl.replace(/\/+$/, '')}/:path*`,
    },
  ];
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  // The development badge overlaps the sidebar preferences on localhost.
  devIndicators: false,
  allowedDevOrigins,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
  output: 'standalone',
  // Redirect before session checks so signed-out bookmarks reach the handbook.
  async redirects() {
    return [
      { source: '/help/faq', destination: '/docs/faq', permanent: true },
      { source: '/docs/voice', destination: '/docs/troubleshooting', permanent: true },
      { source: '/docs/sensors', destination: '/docs/modules', permanent: true },
      { source: '/docs/devices', destination: '/docs/modules', permanent: true },
      { source: '/docs/integrations', destination: '/docs/tools', permanent: true },
    ];
  },
  async rewrites() {
    return backendRewrites();
  },
};

export default nextConfig;

import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');
const storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith('https://')
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
  : null;

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: {
    serverComponentsExternalPackages: ['undici'],
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  images: {
    minimumCacheTTL: 60 * 60 * 24 * 7,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
      },
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
      },
      ...(storageUrl ? [{
        protocol: 'https',
        hostname: storageUrl.hostname,
        port: storageUrl.port,
        pathname: `${storageUrl.pathname.replace(/\/$/, '')}/storage/v1/object/public/images/**`,
      }] : []),
    ],
  },
};

export default withNextIntl(nextConfig);

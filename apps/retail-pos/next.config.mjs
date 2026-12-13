import { getNextPublicEnv } from '../../scripts/next-env.mjs';

/** @type {import('next').NextConfig} */
const isStaticExport = process.env.NEXT_OUTPUT_MODE === 'export';

const nextConfig = {
  devIndicators: false,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  ...(isStaticExport ? { output: 'export', images: { unoptimized: true } } : {}),
  env: getNextPublicEnv(),
  transpilePackages: [
    '@multi-store-retail-erp/ui',
    '@multi-store-retail-erp/config',
    '@multi-store-retail-erp/types',
    '@multi-store-retail-erp/utils',
    '@multi-store-retail-erp/validation',
    '@multi-store-retail-erp/billing-engine',
    '@multi-store-retail-erp/payment-engine',
    '@multi-store-retail-erp/promotion-engine',
    '@multi-store-retail-erp/report-engine',
    '@multi-store-retail-erp/sync-engine',
    '@multi-store-retail-erp/hardware',
  ],
};

export default nextConfig;

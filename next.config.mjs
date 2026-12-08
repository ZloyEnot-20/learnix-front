import { resolveBackendUrl } from "./env.config.mjs"

/** @type {import('next').NextConfig} */
const backendUrl = resolveBackendUrl()

const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  transpilePackages: [
    "tamagui",
    "@tamagui/core",
    "@tamagui/config",
    "@tamagui/toast",
    "@tamagui/stacks",
    "@tamagui/text",
    "@tamagui/portal",
    "@tamagui/button",
    "@tamagui/helpers-tamagui",
    "react-native-web",
  ],
  webpack: (config) => {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "react-native$": "react-native-web",
    }
    config.resolve.extensions = [
      ".web.js",
      ".web.jsx",
      ".web.ts",
      ".web.tsx",
      ...config.resolve.extensions,
    ]
    return config
  },
  async rewrites() {
    return [
      {
        source: "/maintenance",
        destination: "/maintenance.html",
      },
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ]
  },
}

export default nextConfig

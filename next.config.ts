import type { NextConfig } from "next";

const config: NextConfig = {
  // postgres.js is a Node library; keep it out of the bundle.
  serverExternalPackages: ["postgres"],
};

export default config;

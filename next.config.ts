import type { NextConfig } from "next";

const config: NextConfig = {
  // Self-contained server for the Docker image (see Dockerfile).
  output: "standalone",
  // postgres.js is a Node library; keep it out of the bundle.
  serverExternalPackages: ["postgres"],
};

export default config;

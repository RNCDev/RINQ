# Build: install with pnpm, produce Next's standalone server.
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# A lint error stops the deploy here, before the build.
RUN pnpm lint
RUN pnpm build
# Migrations run at deploy (fly.toml release_command): copy the migrator's two packages out of pnpm's links.
RUN mkdir -p /migrate/node_modules && cp -rL node_modules/drizzle-orm node_modules/postgres /migrate/node_modules/ \
  && cp db/migrate-prod.mjs /migrate/migrate.mjs && cp -r db/migrations /migrate/migrations

# Run: only the standalone output and static assets.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /migrate ./migrate
USER node
EXPOSE 3000
CMD ["node", "server.js"]

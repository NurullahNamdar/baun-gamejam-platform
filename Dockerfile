# Tek dosyadan iki imaj: "api" (HTTP, worker, migrasyon) ve "web" (Next.js).
FROM node:24-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@10.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build \
 && pnpm --filter @gj/api --prod --legacy deploy /out/api

FROM node:24-bookworm-slim AS api
ENV NODE_ENV=production STORAGE_DIR=/data/storage
WORKDIR /app
COPY --from=build /out/api ./
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

FROM node:24-bookworm-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# CKMOS API — Multi-stage production Dockerfile (build context: repo root)
FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl \
 && corepack enable && corepack prepare pnpm@10.0.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/workflow-schema/package.json packages/workflow-schema/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile

COPY packages/design-tokens packages/design-tokens
COPY packages/shared-types packages/shared-types
COPY packages/workflow-schema packages/workflow-schema
COPY apps/api apps/api

RUN pnpm --filter @ckmos/design-tokens build \
 && pnpm --filter @ckmos/shared-types build \
 && pnpm --filter @ckmos/workflow-schema build \
 && pnpm --filter @ckmos/api db:generate \
 && pnpm --filter @ckmos/api build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache openssl \
 && corepack enable && corepack prepare pnpm@10.0.0 --activate
USER node

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/packages ./packages
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/apps/api/prisma ./apps/api/prisma

EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]

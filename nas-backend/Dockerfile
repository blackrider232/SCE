# Stage 1: Bundle nas-backend/dist from repo sources (works directly from git clone without prebuilt artifacts)
FROM node:22-alpine AS builder

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
RUN pnpm install --frozen-lockfile

COPY scripts/build-nas.mjs ./scripts/build-nas.mjs
COPY src/ ./src/
COPY nas-backend/ ./nas-backend/
COPY supabase/migrations/ ./supabase/migrations/

RUN node scripts/build-nas.mjs

# Stage 2: Minimal Node 22 production runtime image
FROM node:22-alpine

WORKDIR /app

COPY nas-backend/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund

COPY --from=builder /workspace/nas-backend/dist/ ./dist/

RUN mkdir -p /app/uploads/dauthau /app/uploads/sukien

ENV NODE_ENV=production
ENV PORT=3010
ENV UPLOAD_DIR=/app/uploads

EXPOSE 3010

CMD ["node", "dist/server.mjs"]

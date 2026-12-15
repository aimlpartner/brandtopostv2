# syntax=docker/dockerfile:1
FROM node:22-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libgomp1 && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/jobs/package.json ./apps/jobs/package.json
COPY apps/voice-agent/package.json ./apps/voice-agent/package.json
COPY packages ./packages

RUN pnpm install --frozen-lockfile --filter @brandtopost/voice-agent...

COPY apps/voice-agent ./apps/voice-agent

RUN pnpm --filter @brandtopost/voice-agent... run build

ENV NODE_ENV=production

EXPOSE 8081

CMD ["node", "apps/voice-agent/dist/worker.js", "start"]

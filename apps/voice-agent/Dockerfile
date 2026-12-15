# syntax=docker/dockerfile:1
FROM node:22-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/voice-agent ./apps/voice-agent

RUN pnpm install --frozen-lockfile --filter @brandtopost/voice-agent...
RUN pnpm turbo run build --filter=@brandtopost/voice-agent

ENV NODE_ENV=production

CMD ["node", "apps/voice-agent/dist/worker.js", "start"]

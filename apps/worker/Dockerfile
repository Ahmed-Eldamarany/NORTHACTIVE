FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/worker/package.json ./apps/worker/package.json

RUN npm ci --omit=dev --workspace=@northactive/worker --workspace=@northactive/shared --include-workspace-root

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker

ENV NODE_ENV=production

CMD ["node", "apps/worker/src/index.js"]

FROM node:22-alpine
WORKDIR /workspace

RUN npm install -g pnpm@10

# Install dependencies using workspace root context
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

WORKDIR /workspace/apps/api

EXPOSE 3000
CMD ["node", "--import", "tsx/esm", "src/index.ts"]

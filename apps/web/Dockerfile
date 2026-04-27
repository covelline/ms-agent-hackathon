FROM node:22-alpine
WORKDIR /workspace

RUN npm install -g pnpm@10

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile

COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

WORKDIR /workspace/apps/web

EXPOSE 5173
CMD ["pnpm", "dev", "--host"]

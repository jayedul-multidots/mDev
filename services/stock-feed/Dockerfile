# syntax=docker/dockerfile:1.7
#
# stock-feed: syncs the Nasdaq company list into WordPress and streams stock
# prices into Redis (see src/index.ts). TypeScript is compiled in the build
# stage; the runtime image holds the compiled dist/ and runtime dependencies
# only, and runs as the unprivileged `node` user.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "--enable-source-maps", "dist/index.js"]

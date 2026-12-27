# API + MCP server. (Not built in the authoring environment: verify with `docker build .` before relying on it.)
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/api apps/api
COPY apps/web/package.json apps/web/package.json
COPY evals/package.json evals/package.json
COPY data data
RUN npm install --omit=dev --workspace @twiggy/api --workspace @twiggy/core --include-workspace-root
EXPOSE 8787
CMD ["./node_modules/.bin/tsx", "apps/api/src/server.ts"]

# syntax=docker/dockerfile:1
# reader · 生产镜像：前端静态构建 + 后端 API + SQLite，单容器单端口。
# 构建：docker build -t reader:1.1.0-beta.5 .
# 运行：docker run -d -p 3001:3001 -v reader-data:/data reader:1.1.0-beta.5

ARG NODE_VERSION=22

# ---- 1. 前端构建（产物是纯静态文件） ----
FROM node:${NODE_VERSION}-bookworm AS client-build
WORKDIR /app
# vite.config.js 会读根 package.json 注入版本号，必须一起拷进来
COPY package.json ./
COPY client/package.json client/package-lock.json ./client/
RUN npm ci --prefix client
COPY client ./client
RUN npm run build --prefix client

# ---- 2. 后端依赖（better-sqlite3 是原生模块，单独一层编译/下载） ----
FROM node:${NODE_VERSION}-bookworm AS server-deps
WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN npm ci --prefix server --omit=dev

# ---- 3. 运行时（slim 镜像 + 已编译好的依赖） ----
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    READER_DB_PATH=/data/reader.db \
    READER_DATA_DIR=/data
WORKDIR /app
COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY server ./server
COPY --from=client-build /app/client/dist ./client/dist
# 数据目录必须是可写卷；镜像内先建好并交给非 root 用户
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/src/index.js"]

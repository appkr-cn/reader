# 部署上线

本项目是**单体 Node 应用**：前端 `vite build` 产物是静态文件，由后端在 3001 端口一起托管，
所以线上只需要跑一个进程、开一个端口，不需要额外的前端服务器。

三个必须先想清楚的点：

1. **数据是本地文件**：书库在 `server/data/reader.db`（SQLite），原始文件和解析缓存在
   `server/data/uploads`、`server/data/cache`。容器/服务器重建时这块目录必须挂出来，
   否则书全丢。
2. **应用没有登录体系**：谁打开页面谁就能导入、改、删。放公网前至少加一层 Basic Auth
   （见第 5 节），或者只在局域网/内网用。
3. **单实例**：SQLite 是单写者，PM2 不要开 cluster，容器不要 `--scale` 多副本。

## 0 三种上线形态

| 形态 | 适用 | 代价 | 入口 |
| --- | --- | --- | --- |
| 本机 / 局域网 | 自己用、家里 NAS、公司内网 | 零成本 | `http://<你的IP>:3001` |
| 云服务器 + Docker | 想随时随地访问 | 一台 VPS（1C1G 起）+ 域名（可选） | `https://reader.example.com` |
| 云服务器 + 裸 Node + PM2 | 已有 VPS，不想装 Docker | 手动装 Node / Nginx | 同上 |
| 内网穿透（cloudflared / frp） | 临时演示、不想买服务器 | 电脑不能关机 | 临时 https 域名 |

> 托管平台（Railway / Render / Fly.io）也能跑，但**必须挂持久卷**并把
> `READER_DB_PATH` / `READER_DATA_DIR` 指到卷上；否则每次重新部署书库会被清空。

## 1 本机 / 局域网（最快，5 分钟）

```bash
npm install
npm install --prefix server
npm install --prefix client

npm run build          # 生成 client/dist
npm start              # 等价于 node server/src/index.js，默认 3001
```

打开 `http://<本机IP>:3001/`。只想换端口：`PORT=8080 npm start`。

Windows 放行端口（管理员 PowerShell）：

```powershell
netsh advfirewall firewall add rule name="reader 3001" dir=in action=allow protocol=TCP localport=3001
```

注意：**线上只需要 3001**。5173 是 Vite 开发服务器，不要拿它对外。

## 2 云服务器 + Docker（推荐）

```bash
# 1) 装 Docker（Ubuntu/Debian）
curl -fsSL https://get.docker.com | sh

# 2) 拉代码
git clone <your-repo-url> reader && cd reader

# 3) 构建并后台启动
docker compose up -d --build

# 4) 看日志 / 健康状态
docker compose logs -f
docker compose ps
```

- 镜像内已经包含：构建好的前端、后端依赖（含 `better-sqlite3` 原生模块）、健康检查。
- 数据在命名卷 `reader-data` 的 `/data` 下（`reader.db` + `uploads/` + `cache/`）。
- 想直接看到宿主目录，把 `docker-compose.yml` 的 volumes 换成 `./data:/data`，
  并先执行 `mkdir -p data && sudo chown -R 1000:1000 data`（容器以 uid 1000 运行）。
- 升级：`git pull && docker compose up -d --build`（数据卷不受影响）。

验证：

```bash
curl -s http://127.0.0.1:3001/api/status    # {"ok":true}
```

## 3 云服务器 + 裸 Node + PM2 + Nginx

```bash
# Node 22（NodeSource）
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx

# 部署
sudo mkdir -p /srv && cd /srv
git clone <your-repo-url> reader && cd reader
npm ci && npm ci --prefix server && npm ci --prefix client
npm run build

# 进程守护
sudo npm i -g pm2
pm2 start deploy/ecosystem.config.cjs
pm2 save && pm2 startup     # 按提示执行它输出的那行命令
```

Nginx 反代用仓库里的 `deploy/nginx.conf`：

```bash
sudo cp deploy/nginx.conf /etc/nginx/conf.d/reader.conf
sudo vim /etc/nginx/conf.d/reader.conf     # 改 server_name
sudo nginx -t && sudo systemctl reload nginx
```

HTTPS：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d reader.example.com
```

防火墙只放 80/443，**不要**把 3001 直接暴露出去：

```bash
sudo ufw allow 'Nginx Full' && sudo ufw enable
```

## 4 没有服务器：内网穿透

```bash
# Cloudflare 临时隧道，给你一个 https 域名（进程退出即失效）
cloudflared tunnel --url http://127.0.0.1:3001
```

适合发给朋友试用。数据仍在你本机，本机关机/断网就访问不了；
长期使用请换第 2 或第 3 种。

## 5 公开前的必做清单

- [ ] **加一层鉴权**：应用本身没有账号。Nginx 里打开 `auth_basic`（见 `deploy/nginx.conf` 注释），
      或者只在 VPN / 内网里访问。
- [ ] **只暴露 80/443**：3001 只监听内网，安全组 / ufw 不要放行 3001。
- [ ] **HTTPS**：`certbot --nginx` 一条命令。
- [ ] **上传上限**：后端单本上限 300MB，Nginx `client_max_body_size` 配到 320m，
      否则大 PDF 直接 413。
- [ ] **备份**：见下一节，先跑通一次恢复流程再往里面存重要书。
- [ ] **CORS**：后端默认 `cors()` 放开，同源部署没问题；如果要给其他站点调用，
      改成白名单，别长期全开。

### 上传接口与数据落盘

公开部署前先弄清「谁都能传、文件落在哪」这两件事：

| 项 | 实际行为 |
| --- | --- |
| 导入接口 | `POST /api/books/import`（multipart，字段 `file` + 可选 `title` / `author` / `categoryId` / `recommendation` / `force`） |
| 鉴权 | **没有**。整个 `/api/*` 都没有账号体系，也没限流；能访问站点的人都能导入、改名、删除 |
| 原始文件 | `<READER_DATA_DIR>/uploads/<书籍 uuid>.<真实格式>`（格式按嗅探结果，不看扩展名） |
| 解析产物 | `<READER_DATA_DIR>/cache/<书籍 uuid>/`（EPUB / DOCX / PPTX 抽出的图片、PDF 预渲染页） |
| 暂存 | `<READER_DATA_DIR>/tmp/<uuid>.part`，成功即 `rename` 进 uploads，失败删除 |
| 数据库 | `<READER_DATA_DIR>/reader.db`（SQLite，含正文分块） |
| 默认目录 | 本机直跑：`server/data/`；Docker：`/data`（卷 `reader-data`） |
| 大小上限 | 后端 300MB / 本，Nginx `client_max_body_size 320m` |

结论：

- 上传的文件**只**落在数据目录里，仓库不含任何书（`.gitignore` 已排除
  `server/data/*.db`、`uploads/*`、`cache/`、`tmp/`，只留 `uploads/.gitkeep`）。
  换机器 = 把 `server/data` 整个搬过去，书和进度一起过去。
- 想限制「只有我能传」，最省事的是 Nginx `auth_basic`（`deploy/nginx.conf` 里已有注释好的模板），
  浏览器会弹出账号框，对网页和 `/api` 同时生效，应用代码不用改。
- 目前**没有**「扫描固定文件夹自动导入」的入口，入库只走上传接口与界面「导入」按钮。
  如果更想「把书丢进服务器某个目录，然后在页面点一下收录」，需要新增一个扫描接口
  （读目录 → 复用同一套解析 / 判重 → 入库），并在后面同样挂上鉴权。

## 6 备份与迁移

要备份的只有 `server/data`（Docker 是卷 `reader-data`）：

```bash
# 停服冷备（最稳）
pm2 stop reader        # 或 docker compose stop
tar czf reader-data-$(date +%F).tgz -C server data
pm2 start reader

# 不停服热备 SQLite（WAL 模式下直接 cp 可能不一致）
sqlite3 server/data/reader.db ".backup 'backup-$(date +%F).db'"
```

`uploads/` 是用户在读的原文件，**必须备份**；`cache/` 只是 PPTX 预渲染和图片抽取产物，
丢了会按需重建，可以不备。

迁移到新机器：把整个 `data` 目录拷过去，配好环境变量启动即可，不需要重新导入。

## 7 升级版本

```bash
git pull
npm ci && npm ci --prefix server && npm ci --prefix client   # 依赖有变动时
npm run build
pm2 restart reader                                            # 或 docker compose up -d --build
```

发版前先按 `AGENTS.md` 的「打版」流程判定版本位、更新 `CHANGELOG.md` 并同步版本号，
`/api/status` 与侧栏徽标会跟着变。

## 8 常见故障

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 上传稍大文件报 413 | Nginx 默认 body 1MB | `client_max_body_size 320m` |
| 上传大 PDF 转圈后 502/504 | 反代读超时 | `proxy_read_timeout 300s`，并关 `proxy_request_buffering` |
| 容器起来就退出，日志 EACCES | `/data` 不可写 | 用命名卷，或 `chown -R 1000:1000 ./data` |
| `better-sqlite3` 安装报编译错误 | 缺构建工具 / Node 版本过旧 | 用 Node 22；Debian 装 `build-essential python3` |
| 刷新子路由 404 | 反代只代理了 `/api` | 必须把 `/` 整体反代给 3001，前端路由由 Express 通配兜底 |
| 中文 PDF 正文空白 | 构建产物缺 `dist/pdfjs`（cmaps / 标准字体） | 用仓库的 `npm run build`，它会把两个资源目录拷进 `dist/pdfjs` |
| 两个进程抢库 | PM2 cluster 或多副本 | 固定单实例 fork |

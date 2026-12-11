# 部署上线

本项目是**单体 Node 应用**：前端 `vite build` 产物是静态文件，由后端 Express 在 3104 端口一起托管，
线上只跑一个进程、开一个端口，不需要额外的前端服务器或反向代理。

三个必须先想清楚的点：

1. **数据是本地文件**：书库在 `server/data/reader.db`（SQLite），原始文件和解析缓存在
   `server/data/uploads`、`server/data/cache`。服务器重建时这块目录必须保留，否则书全丢。
2. **应用没有登录体系**：谁打开页面谁就能导入、改、删。只在内网 / 受限网络使用，不要直接暴露公网。
3. **单实例**：SQLite 是单写者，systemd 固定单实例，不要开多副本。

## 1 本机 / 局域网

```bash
npm install
npm install --prefix server
npm install --prefix client

npm run build          # 生成 client/dist
npm start              # 等价于 node server/src/index.js，端口 3104
```

打开 `http://<本机IP>:3104/`。只想换端口：`PORT=8080 npm start`。

Windows 放行端口（管理员 PowerShell）：

```powershell
netsh advfirewall firewall add rule name="reader 3104" dir=in action=allow protocol=TCP localport=3104
```

注意：**线上只需要 3104**。5104 是 Vite 开发服务器，不要拿它对外。

## 2 服务器上线（裸 Node + systemd）

### 2.1 首次准备

服务器为 Ubuntu，Node 20+；基础环境（Node、时区、防火墙、端口段 3101-3199）由母版
`_shipkit/server-setup/init-ubuntu.sh` 一次性装好。

### 2.2 建壳

在服务器上用母版 `_shipkit/provision.sh` 建系统用户、目录与 systemd 单元（幂等）：

```bash
sudo bash provision.sh reader 3104 "书斋阅读器"
```

它会创建：

- 专用系统用户 `app-reader`（无登录 shell）；
- 目录 `/opt/apps/reader`；
- 单元 `/etc/systemd/system/reader.service`，`ExecStart=/usr/local/bin/node server/src/index.js`，
  `Environment=PORT=3104`、`TZ=Asia/Shanghai`，`Restart=always`。

单元实例副本归档在母版 `_shipkit/server-setup/reader.service`，权威版本在服务器上。

### 2.3 首次推送并拉起

本机项目根目录：

```bash
npm run build
npm run ship:server          # 推前端 + 后端，重启服务（首次需在服务器装一次生产依赖）
```

之后日常改动只推产物：`npm run ship`；后端改动连后端一起推并重启：`npm run ship:server`。

健康检查：`GET http://127.0.0.1:3104/api/status`，返回 `{"ok":true}`。

日志：`journalctl -u reader -f`。

## 3 数据落盘与备份

| 项 | 实际行为 |
| --- | --- |
| 导入接口 | `POST /api/books/import`（multipart，字段 `file` + 可选 `title` / `author` / `categoryId` / `recommendation` / `force`） |
| 鉴权 | **没有**。整个 `/api/*` 都没有账号体系，也没限流；能访问站点的人都能导入、改名、删除 |
| 原始文件 | `<READER_DATA_DIR>/uploads/<书籍 uuid>.<真实格式>`（格式按嗅探结果，不看扩展名） |
| 解析产物 | `<READER_DATA_DIR>/cache/<书籍 uuid>/`（EPUB / DOCX / PPTX 抽出的图片、PDF 预渲染页） |
| 暂存 | `<READER_DATA_DIR>/tmp/<uuid>.part`，成功即 `rename` 进 uploads，失败删除 |
| 数据库 | `<READER_DATA_DIR>/reader.db`（SQLite，含正文分块） |
| 默认目录 | `server/data/` |
| 大小上限 | 后端 300MB / 本 |

- 上传的文件**只**落在数据目录里，仓库不含任何书（`.gitignore` 已排除
  `server/data/*.db`、`uploads/*`、`cache/`、`tmp/`，只留 `uploads/.gitkeep`）。
- 换机器 = 把 `server/data` 整个搬过去，书和进度一起过去。

备份（先跑通一次恢复流程再存重要书）：

```bash
# 停服冷备（最稳）
sudo systemctl stop reader
tar czf reader-data-$(date +%F).tgz -C server data
sudo systemctl start reader

# 不停服热备 SQLite（WAL 模式下直接 cp 可能不一致）
sqlite3 server/data/reader.db ".backup 'backup-$(date +%F).db'"
```

`uploads/` 是用户在读的原文件，**必须备份**；`cache/` 只是预渲染和图片抽取产物，
丢了会按需重建，可以不备。

## 4 升级版本

```bash
git pull
npm ci && npm ci --prefix server && npm ci --prefix client   # 依赖有变动时
npm run build
sudo systemctl restart reader
```

发版前先按 `AGENTS.md` 的「打版」流程判定版本位、更新 `CHANGELOG.md` 并同步版本号，
`/api/status` 与侧栏徽标会跟着变。

## 5 常见故障

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 刷新子路由 404 | 入口路径没兜底 | Express 通配 `sendFile index.html` 已兜底；若被改动需补回 `/` 整体回退 |
| 中文 PDF 正文空白 | 构建产物缺 `dist/pdfjs`（cmaps / 标准字体） | 用仓库的 `npm run build`，它会把两个资源目录拷进 `dist/pdfjs` |
| 两个进程抢库 | 多实例 / 多副本 | systemd 固定单实例 fork，不要开 cluster 或多副本 |
| 健康检查 15 秒无响应 | 服务未起来 / 端口被占 | `journalctl -u reader -n 30 --no-pager` 看日志，核对 `host.json` 的 `healthPath` |
| `EACCES` 写 DB | `server/data` 属主不对 | 属主应为 `app-reader`，`chown -R app-reader:app-reader server/data` |
| better-sqlite3 安装报编译错误 | 缺构建工具 / Node 版本过旧 | 用 Node 20+；Debian 装 `build-essential python3` |

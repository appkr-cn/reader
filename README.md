# 书斋 · reader

> 本地优先的多格式电子书阅读器：拖进文件就是一本能读的书。

![version](https://img.shields.io/badge/version-1.1.0-53ff18?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-black?style=flat-square)
![node](https://img.shields.io/badge/node-%E2%89%A5%2020-2f9c09?style=flat-square)
![vue](https://img.shields.io/badge/vue-3.5-42b883?style=flat-square)

一次导入，服务端把 PDF / EPUB / Word / PPT / 纯文本统一归一成「章节 + 块模型」，
前端只认三种阅读形态（重排 / 固定页 / 幻灯片），因此同一套目录、主题、字号、
栏宽、进度记忆可以服务所有格式，而不是每种文件各写一个阅读器。

![发现页](docs/screenshots/01-discover.png)

## 功能

- **多格式导入**：PDF、EPUB 2/3、DOCX、PPTX、TXT、Markdown；扩展名只作提示，
  真正判定看文件魔数（把 `.docx` 改名成 `.txt` 也能正确识别）。
- **导入整理台**：一次多选，先整理再解析——逐本精简书名、填作者、选归属导航、
  写推荐语，支持统一归类 / 追加文件 / 移除；确认后才落库。
- **内容判重**：按上传原始字节的 `SHA-256` 判重，命中直接跳过并给出「已存在：《X》」，
  也可显式「仍要导入」放行；书架里另有「找出重复」批量定位存量副本。
- **两套书架版式**：横排书脊（可横向滚动、悬停抬起、陈列态无缝循环）与书封宫格，
  切换只改版式，不改导航归属。
- **阅读器四形态**：重排正文、固定页 PDF、双页、幻灯片；四套主题、字号 / 栏宽 /
  页边距可调，目录侧栏、页眉页脚、进度记忆、沉浸模式一应俱全。
- **书目编辑台**：按当前导航范围筛选书单，连续编辑多本后统一保存，保存后书架
  自动定位到刚改过的那本书。
- **分类与导航管理**：左下角「管理」浮层里集中新建 / 重命名 / 删除 / 上下移，每类显示书数，
  默认分类受保护；导航行本身是纯选择按钮，不带行内操作菜单。
- **站点标识**：同一个「管理」浮层里可改站点名称与图标，实时同步到侧栏品牌、
  浏览器标题和 favicon；图标自动裁成 128×128 方形，随书库数据一起备份。

| 宫格版式 | 阅读页 |
| --- | --- |
| ![宫格](docs/screenshots/02-grid.png) | ![阅读页](docs/screenshots/03-reading.png) |

| 书目编辑台 |
| --- |
| ![编辑台](docs/screenshots/04-editor.png) |

## 支持格式

| 格式 | 扩展名 | 处理方式 | 阅读形态 |
| --- | --- | --- | --- |
| 纯文本 | `.txt` | 编码探测（UTF-8 / GB18030 / Big5 / UTF-16）→ 章节切分 | 重排 |
| Markdown | `.md` `.markdown` | 转块模型，保留标题 / 列表 / 代码 / 图片 | 重排 |
| EPUB | `.epub` | 解包 → OPF/NAV → 逐节消毒 XHTML → 块模型 | 重排（固定版式 EPUB 例外） |
| Word | `.docx` | mammoth 转语义 HTML → 块模型 | 重排 |
| PDF | `.pdf` | 读书签 / 页数 / 元数据 → 一律原页渲染（pdf.js） | 固定页 |
| PowerPoint | `.pptx` | 导入时预渲染为 HTML/SVG 幻灯片 | 幻灯片 |

旧版 `.doc` `.ppt`、`.mobi` `.azw3` 需要先用外部工具转换（LibreOffice / calibre），
扫描版 PDF 走原页渲染，不做 OCR。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | Vue 3、Vite 6、Pinia（无路由，导航由状态驱动） |
| 后端 | Express 4、better-sqlite3（单文件 SQLite） |
| 解析 | pdfjs-dist、pdf-parse、mammoth、jszip + cheerio、markdown-it、iconv-lite + chardet、@mesha/pptxjs |
| 安全 | sanitize-html（正文 HTML 一律服务端消毒，前端不 `v-html` 未消毒内容） |
| 测试 | Playwright Core（复用系统 Chrome / Edge） |

## 快速开始

要求 Node.js ≥ 20（推荐 22）。

```bash
git clone <your-repo-url> reader
cd reader

npm install                     # 根目录：并发启动脚本
npm install --prefix server     # 后端依赖（better-sqlite3 为原生模块）
npm install --prefix client     # 前端依赖

npm run dev                     # 后端 3001 + 前端 5173 一起启动
```

打开 <http://127.0.0.1:5173/>，点右上角「导入」即可添加第一本书。

生产模式：`npm run build` 后 `npm start`，后端会直接托管 `client/dist`，
只需访问 <http://127.0.0.1:3001/>。

### 数据与配置

书库、原始文件和缓存默认落在 `server/data/`（已在 `.gitignore` 中排除）：

```
server/data/
├── reader.db        SQLite：书籍、分类、设置、章节缓存索引
├── uploads/         原始上传文件（<id>.<format>）
└── cache/           PPTX 预渲染产物、EPUB/DOCX 抽出的图片
```

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 后端端口 |
| `READER_DB_PATH` | `server/data/reader.db` | SQLite 文件路径 |
| `READER_DATA_DIR` | `server/data` | 上传与缓存根目录 |
| `READER_API_TARGET` | `http://127.0.0.1:3001` | Vite 开发代理的 API 目标 |

## 部署上线

构建产物由后端一起托管，线上只需一个进程、一个端口（3001），**不需要单独的前端服务器**。

```bash
# 本机 / 局域网
npm run build && npm start            # 打开 http://<本机IP>:3001/

# 有 Docker 的服务器
docker compose up -d --build          # 数据在命名卷 reader-data 的 /data 下
```

仓库已备好 `Dockerfile`、`docker-compose.yml`、`deploy/nginx.conf`（含 300MB 上传与超时配置）、
`deploy/ecosystem.config.cjs`（PM2 单实例守护）。

三点必须注意：书库是本地 SQLite，`server/data`（或容器 `/data`）必须持久化；
应用没有登录体系，放公网前请加一层 Basic Auth；SQLite 单写者，只能单实例运行。

完整步骤（VPS + Docker / 裸 Node + PM2 + Nginx + HTTPS / 内网穿透、备份迁移、常见故障）
见 [`docs/deploy.md`](docs/deploy.md)。

## 目录结构

```
reader/
├── client/                     Vue 3 + Vite 前端
│   ├── public/                 favicon、设计令牌预览页
│   └── src/
│       ├── api/                后端接口封装
│       ├── components/         书架、阅读面板、编辑台、导入整理台、导航管理
│       ├── stores/             Pinia：导航、书库、阅读设置
│       ├── styles/             tokens.css（全站设计令牌）
│       └── views/              ReaderView（书架页 / 阅读页切换）
├── server/                     Express + SQLite 后端
│   └── src/
│       ├── routes/             books / categories / settings
│       ├── services/           格式嗅探、解析、元数据、分块、目录、文本解码
│       └── db.js               表结构与幂等迁移
├── tests/                      Playwright 回归脚本 + 样本生成
├── docs/                       设计系统、格式方案、PDF 渲染、元数据、排版、部署
├── deploy/                     nginx.conf / PM2 配置
├── Dockerfile                  单镜像：前端构建 + 后端 + 健康检查
├── CHANGELOG.md                版本记录与打版判定规则
└── AGENTS.md                   项目协作规范与硬性契约
```

## API 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/status` | 健康检查 |
| `GET` | `/api/books` | 书库列表（含进度、分类、推荐语） |
| `POST` | `/api/books/import` | 导入一本书；命中内容哈希返回 `409 duplicate` |
| `POST` | `/api/books/check-duplicates` | 批量预检内容哈希 |
| `GET` | `/api/books/duplicates` | 存量重复组 |
| `GET` | `/api/books/:id` | 书籍骨架与章节元数据（**不返回全文**） |
| `GET` | `/api/books/:id/sections/:index` | 按需取单章正文 |
| `GET` | `/api/books/:id/asset/*` | EPUB / DOCX 抽出的图片资源 |
| `GET` | `/api/books/:id/file` | 原始文件（PDF 原页渲染用） |
| `PUT` | `/api/books/:id` | 更新书名 / 作者 / 分类 / 推荐语 |
| `PUT` | `/api/books/:id/progress` | 保存阅读进度 |
| `POST` | `/api/books/reidentify` | 重新识别元数据（`force` 才覆盖手动修改） |
| `DELETE` | `/api/books/:id` | 删除书籍与文件 |
| `GET/POST/PUT/DELETE` | `/api/categories` | 分类增改删与 `reorder` 排序 |
| `GET/PUT` | `/api/settings` | 阅读设置（主题、字号、栏宽等） |

## 测试

回归用 `playwright-core` 驱动系统已安装的 Chrome / Edge（不下载浏览器）。
若自动探测失败，用 `READER_BROWSER` 指向浏览器可执行文件：

```bash
export READER_BROWSER="/path/to/chrome"   # Windows: C:/Program Files/.../chrome.exe
```

脚本默认要求显式指定隔离环境，不会误打生产数据：

```bash
# 1) 隔离后端：独立的库与数据目录
PORT=3102 READER_DB_PATH=/tmp/reader/reader.db READER_DATA_DIR=/tmp/reader/data \
  node server/src/index.js

# 2) 隔离前端：代理指向隔离后端
READER_API_TARGET=http://127.0.0.1:3102 \
  npm run dev --prefix client -- --port 5175

# 3) 指向隔离环境跑脚本
export READER_TEST_BASE=http://127.0.0.1:5175/
export READER_TEST_API=http://127.0.0.1:3102/api
export READER_DATA_DIR=/tmp/reader/data

node tests/e2e.mjs
```

> 跑全套前请先清空隔离库：`e2e.mjs` 依赖「空库空态」，
> `motion-effects.mjs` 结束时会把库恢复成 18 本。

| 脚本 | 覆盖 |
| --- | --- |
| `e2e` `home` `manage` `nav` | 导入 → 阅读 → 进度、书架交互、书籍管理、分类导航 |
| `reading-v2` `reading-scroll` `pdf-kind` | 四种阅读形态、翻页回页首、PDF 原页渲染 |
| `import-quality` `import-stay` `formats` `documents` `metadata` | 解析质量、导入后留在原页、各格式样本、元数据识别 |
| `view-switch` `shelf-lift` `motion-effects` | 版式切换、书架 V5 几何契约、动效与循环 |
| `import-organize` `nav-manager` `dedupe` `book-editor` | 导入整理台、导航管理、内容判重、书目编辑台 |
| `layout` `toc` | 只读结构诊断（正文版式 / 目录生成） |

`tests/make-samples.mjs` 可在无外部素材时重建 DOCX / EPUB / Markdown 样本。

需要真实 PDF 的四个脚本（`reading-v2` / `reading-scroll` / `pdf-kind` / `import-quality`）
用 `READER_SAMPLE_DIR` 指向自备样本目录（文件名见各脚本顶部）；未设置或文件缺失时
输出 `SKIP` 并退出 0，不会在别人的机器上报「伪失败」：

```bash
export READER_SAMPLE_DIR="$HOME/Downloads/reader-samples"
```

## 设计文档

| 文档 | 内容 |
| --- | --- |
| [`docs/design-system.md`](docs/design-system.md) | 设计令牌、色彩与动效规范、书架版面、阅读页版面、组件清单 |
| [`docs/formats.md`](docs/formats.md) | 多格式支持方案与库选型 |
| [`docs/pdf-rendering.md`](docs/pdf-rendering.md) | PDF 原页渲染与中文 CMap / 字体资源 |
| [`docs/metadata.md`](docs/metadata.md) | 书名 / 作者识别规则 |
| [`docs/typography.md`](docs/typography.md) | 正文排版、分页与度量 |
| [`docs/deploy.md`](docs/deploy.md) | 部署上线：Docker / PM2 + Nginx + HTTPS、备份迁移、故障排查 |
| [`CHANGELOG.md`](CHANGELOG.md) | 版本记录：每个版本改了什么，以及打版时怎么判定版本位 |
| [`AGENTS.md`](AGENTS.md) | 硬性契约（导航解耦、按需加载正文、书架几何、判重规则等） |

## 已知限制

- 单机单用户定位下，接口与数据表以「够用且稳定」为准，升级前先备份 `server/data`。
- 单机单用户：没有账号体系与云同步，数据只在本机 SQLite。
- 判重只认内容哈希——同一本书的不同版本（内容不同）会并存，这符合预期。
- EPUB / DOCX 重排会丢弃原版式（页眉页脚、文本框、浮动图片）；
  PDF 与 PPTX 保留原貌。
- 扫描版 PDF 需要先做 OCR，本工具不做文字识别。

## 许可

[MIT](LICENSE)

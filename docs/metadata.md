# 书名 / 作者识别

导入与「重新识别」共用一套规则，实现在 `server/src/services/metadata.js`。

## 参考实现

| 项目 | 取用的做法 |
| --- | --- |
| [Calibre-Web](https://github.com/janeczku/calibre-web) `cps/uploader.py#pdf_meta` | XMP 优先 → PDF DocumentInfo 兜底 → 文件名兜底，作者缺失标记 Unknown |
| [calibre](https://manual.calibre-ebook.com/generated/zh_CN/ebook-meta.html) `ebook-meta` | 格式内嵌元数据优先，读不到才看文件名 |
| [linp1314/reader](https://github.com/linp1314/reader/blob/main/docs/architecture.md) | 元数据优先级链（手动 > 内嵌 > provider > 文件名）；文件名切分「有证据才切」，否则整串作书名、作者留空 |

## 优先级

```
书名：文件名解析  >  内嵌元数据（需通过相似度校验）  >  原始文件名
作者：首页「作者：X / X 著」  >  内嵌元数据  >  文件名证据
```

内嵌元数据**不是无条件优先**。中文 PDF 的 `Info` 字典大量是本地路径、`untitled`、`P3`、
`Administrator`，甚至 GBK 乱码。实测样例：

| 书 | Info.Title | Info.Author |
| --- | --- | --- |
| 围炉夜话 | `E:\xj\03-11\北京泛舟横渡书刊发?` | `Administrator` |
| 小窗幽记 | `untitled` | `xuan` |
| 天纪·人间道 | `涔剧埐澶? 浞€`（乱码） | `xuan` |
| 人纪系列之针灸教程 | `P3` | `xuan` |

因此：

- 标题含路径符 / 问号 / 替换字符、或为 `untitled` / `doc1` / 用户名 → 丢弃。
- 过短的纯英文编号（`P3`、`v1`）→ 丢弃。
- 内嵌标题与文件名标题的字符集合 Jaccard 相似度 < 0.5 → 视为不同书，保留文件名标题。
- 文件名是纯编号 / `book1` / `scan` 这类弱信息时，才允许内嵌标题接管。

## 文件名切分

只在这几种有证据的情况下切出作者，其余整串作书名：

1. `《书名》作者`
2. `作者：X` / `X 著` / `X 编著` / `X 主编`
3. 尾括号人名：`书名(作者)`
4. 一侧是中文人名（2–4 字且首字为常见姓氏 / 复姓）或拉丁人名，另一侧长度 ≥ 4
5. `人名 + X系列之 + 书名`（如「倪海厦人纪系列之针灸教程」）

保守兜底：两侧都 ≤ 3 字不切（避免「诗经-国风」把「国风」当人）、多人名候选不切、
英文虚词开头（`The Guide`）不算人名。原则是**宁漏勿错**：漏一个作者用户随手能补，
猜错作者会让书归到别人名下且不易发现。

## 噪声清洗

- 整组丢弃：`【电子教材】`、`（可打印）`、`（明）`（朝代）、`（第 1 版）` 这类版本括号。
- 整段丢弃：`分段`、`配释文`、`长文无释文`、`详细有图版`、`高清`、`扫描版`、`OCR` 等版本说明段。
- 尾部剥离：无分隔符时按 `EDITION_SUFFIXES` 从尾部剥（「天纪紫微斗数笔记详细有图版」→「天纪紫微斗数笔记」）。
- 分隔符原样保留：`e2e-book` 不会被改写成 `e2e·book`。

## 重新识别

```
POST /api/books/reidentify
{ "ids": ["..."], "force": false }
```

- 默认跳过 `title_source = 'manual'` 的书（用户在内容管理里改过名）。
- `force: true` 才会覆盖手动书名。
- PDF 只解析首页（`getText({ first: 1 })` + `getInfo`），9 本书约 0.8 秒。
- 结果写回 `books.title / author / title_source / author_source` 与 `skeleton.metadata`。
- 前端入口：书架页顶部「↻」按钮，完成后提示「已更新 N 本，跳过 M 本」。

## 测试

`tests/metadata.mjs`：38 项，覆盖真实文件名、常见命名格式、保守策略、版本词判定、
内嵌元数据可信度、首页作者模式。纯函数，不依赖服务与数据库。

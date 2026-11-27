import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const JSZip = require('../server/node_modules/jszip');

/**
 * 生成测试样本（无外部依赖，随时可重建）：
 *   tests/fixtures/sample.docx  Word：标题 / 段落 / 列表 / 表格 / 图片
 *   tests/fixtures/sample.epub  EPUB3：nav 目录 / 两章 / 图片
 *   tests/fixtures/sample.md    Markdown：标题 / 列表 / 代码 / 表格
 */

const dir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(dir, { recursive: true });

// 1×1 透明 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+4wAAAABJRU5ErkJggg==',
  'base64',
);

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

const docxDocument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 测试导入</w:t></w:r></w:p>
    <w:p><w:r><w:t>这是一段中文正文，用来验证 Word 解析后的段落是否完整，标点：，。！？</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>小节标题</w:t></w:r></w:p>
    <w:p><w:r><w:t>列表前面的说明段落。</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr><w:r><w:t>条目一</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr><w:r><w:t>条目二</w:t></w:r></w:p>
    <w:tbl>
      <w:tr><w:tc><w:p><w:r><w:t>列 A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>列 B</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>值 1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>值 2</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl>
    <w:p><w:r><w:drawing><wp:inline>
      <wp:extent cx="914400" cy="914400"/>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="pic.png"/><pic:cNvPicPr/></pic:nvPicPr>
          <pic:blipFill><a:blip r:embed="rIdImg1"/></pic:blipFill>
          <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr>
        </pic:pic>
      </a:graphicData></a:graphic>
    </wp:inline></w:drawing></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第二章 结束</w:t></w:r></w:p>
    <w:p><w:r><w:t>结束段落，确保多章切分与目录生成正常。</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

const docxStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/></w:style>
</w:styles>`;

const docxRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
</Relationships>`;

const docxContentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

const docxRootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

const docxCore = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>示例文档标题</dc:title>
  <dc:creator>测试作者</dc:creator>
</cp:coreProperties>`;

async function makeDocx() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', docxContentTypes);
  zip.file('_rels/.rels', docxRootRels);
  zip.file('docProps/core.xml', docxCore);
  zip.file('word/document.xml', docxDocument);
  zip.file('word/styles.xml', docxStyles);
  zip.file('word/_rels/document.xml.rels', docxRels);
  zip.file('word/media/image1.png', PNG);
  fs.writeFileSync(path.join(dir, 'sample.docx'), await zip.generateAsync({ type: 'nodebuffer' }));
}

const epubOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bid">urn:uuid:test-0001</dc:identifier>
    <dc:title>示例电子书</dc:title>
    <dc:creator>测试作者</dc:creator>
    <dc:language>zh-CN</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="pic" href="images/pic.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>`;

const epubNav = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>目录</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>目录</h1>
    <ol>
      <li><a href="ch1.xhtml">第一章 电子书开头</a></li>
      <li><a href="ch2.xhtml">第二章 电子书结尾</a></li>
    </ol>
  </nav>
</body>
</html>`;

const ch1 = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>第一章</title><link rel="stylesheet" href="style.css"/></head>
<body>
  <h1>第一章 电子书开头</h1>
  <p>这是 EPUB 的第一段正文，包含<em>强调</em>与中文标点：，。！？</p>
  <p>第二段用于验证多段落排版。</p>
  <img src="images/pic.png" alt="示意图"/>
  <script>window.alert('xss')</script>
</body>
</html>`;

const ch2 = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>第二章</title></head>
<body>
  <h1>第二章 电子书结尾</h1>
  <p>第二章的正文内容，用于验证目录跳转与多章切分。</p>
  <blockquote>这是一段引用文字。</blockquote>
</body>
</html>`;

async function makeEpub() {
  const zip = new JSZip();
  // mimetype 必须是第一个条目且不压缩
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
  zip.file('OEBPS/content.opf', epubOpf);
  zip.file('OEBPS/nav.xhtml', epubNav);
  zip.file('OEBPS/ch1.xhtml', ch1);
  zip.file('OEBPS/ch2.xhtml', ch2);
  zip.file('OEBPS/style.css', 'body{font-family:serif}');
  zip.file('OEBPS/images/pic.png', PNG);
  fs.writeFileSync(path.join(dir, 'sample.epub'), await zip.generateAsync({ type: 'nodebuffer' }));
}

async function makeMd() {
  const text = `# 第一章 Markdown 开头

这是一段普通正文，包含 **加粗** 与 \`行内代码\`。

## 小节标题

- 条目一
- 条目二

\`\`\`js
const a = 1;
console.log(a);
\`\`\`

| 列 A | 列 B |
| --- | --- |
| 值 1 | 值 2 |

![外链图片](https://example.com/x.png)

# 第二章 Markdown 结尾

结尾段落。
`;
  fs.writeFileSync(path.join(dir, 'sample.md'), text, 'utf8');
}

await makeDocx();
await makeEpub();
await makeMd();
console.log('samples written to', dir);

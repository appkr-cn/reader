// 站点标识回归：导航管理浮层里的「站点名称 + 图标」
// 名称与图标应同步到左侧导航品牌、浏览器标题与 favicon，并在刷新后保留。
// 脚本自己还原默认值，跑完不污染隔离库。

import { launch } from './_browser.mjs';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

const NAME = '夜读斋';
const DEFAULT_NAME = '书斋';
// 1×1 透明 PNG：只验证链路，不关心画面
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};
const getSettings = async () => (await fetch(`${API}/settings`)).json();
const saveSettings = (patch) => fetch(`${API}/settings`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
});

async function main() {
  // 起始状态归零，避免上次异常中断留下自定义品牌
  await saveSettings({ siteName: DEFAULT_NAME, siteIcon: '' });

  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.brand-text strong', { timeout: 10000 });

    check('默认品牌名为「书斋」', (await page.locator('.brand-text strong').textContent()).trim() === DEFAULT_NAME);
    check('默认用名称首字占位', await page.locator('.brand-mark img').count() === 0
      && (await page.locator('.brand-mark').innerText()).trim().startsWith('书'));
    check('默认标题为「书斋」', (await page.title()) === DEFAULT_NAME, await page.title());

    // ---------- 打开管理浮层 ----------
    await page.locator('.manage-btn').click();
    await page.waitForSelector('.nm-panel', { timeout: 6000 });
    check('管理浮层含站点标识区块', await page.locator('.nm-site').count() === 1);
    const nameInput = page.locator('.nm-site-name');
    check('名称初值与当前一致', (await nameInput.inputValue()) === DEFAULT_NAME, await nameInput.inputValue());
    check('保存按钮未改动时禁用', await page.locator('.nm-site-save').isDisabled());
    check('清除图标未设图时禁用',
      await page.locator('.nm-site').getByRole('button', { name: '清除图标' }).isDisabled());

    // ---------- 改名 + 上传图标 ----------
    await nameInput.fill(NAME);
    check('改名后保存按钮可用', !(await page.locator('.nm-site-save').isDisabled()));
    await page.locator('.nm-file').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: PNG });
    await page.waitForSelector('.nm-icon-pick img', { timeout: 4000 });
    check('选图后出现方形预览', await page.locator('.nm-icon-pick img').count() === 1);
    check('保存按钮文案为「保存」', (await page.locator('.nm-site-save').innerText()).trim() === '保存',
      await page.locator('.nm-site-save').innerText());
    await page.locator('.nm-site-save').click();
    await page.waitForSelector('.nm-toast', { timeout: 2000 });
    check('保存后浮出动态提示', (await page.locator('.nm-toast').innerText()).includes('已保存'),
      await page.locator('.nm-toast').innerText());
    await page.waitForTimeout(500);
    check('保存后按钮回到禁用', await page.locator('.nm-site-save').isDisabled());

    check('侧栏品牌名同步', (await page.locator('.brand-text strong').textContent()).trim() === NAME);
    check('侧栏品牌图标同步', await page.locator('.brand-mark img').count() === 1);
    check('浏览器标题同步', (await page.title()) === NAME, await page.title());
    const href = await page.evaluate(() => document.querySelector('link[rel="icon"]').getAttribute('href'));
    check('favicon 切到自定义图', href.startsWith('data:image/png'), href.slice(0, 24));

    const saved = await getSettings();
    check('名称与图标写入后端', saved.siteName === NAME && String(saved.siteIcon).startsWith('data:image/png'),
      `${saved.siteName} / ${String(saved.siteIcon).slice(0, 20)}`);

    // ---------- 刷新后保留 ----------
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.brand-text strong');
    check('刷新后品牌名保留', (await page.locator('.brand-text strong').textContent()).trim() === NAME);
    check('刷新后图标保留', await page.locator('.brand-mark img').count() === 1);
    check('刷新后标题保留', (await page.title()) === NAME);

    // ---------- 折叠态也显示图标 ----------
    await page.locator('.collapse-btn').click();
    await page.waitForSelector('.side.collapsed');
    check('折叠态品牌块仍是图标', await page.locator('.brand-mark img').count() === 1);
    await page.locator('.collapse-btn').click();
    await page.waitForSelector('.side.collapsed', { state: 'hidden' });

    // ---------- 还原默认 ----------
    await page.locator('.manage-btn').click();
    await page.waitForSelector('.nm-panel');
    await page.locator('.nm-site-name').fill(DEFAULT_NAME);
    await page.locator('.nm-site').getByRole('button', { name: '清除图标' }).click();
    await page.locator('.nm-site-save').click();
    await page.waitForTimeout(500);

    check('还原后品牌文字回默认', (await page.locator('.brand-text strong').textContent()).trim() === DEFAULT_NAME);
    check('还原后回到名称首字', await page.locator('.brand-mark img').count() === 0);
    check('还原后标题回默认', (await page.title()) === DEFAULT_NAME);
    const back = await getSettings();
    check('还原已写回后端', back.siteName === DEFAULT_NAME && back.siteIcon === '',
      `${back.siteName} / ${back.siteIcon}`);

    check('全程无控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    await browser.close();
    // 异常中断也要把品牌恢复，别影响其它脚本的截图断言
    await saveSettings({ siteName: DEFAULT_NAME, siteIcon: '' });
  }

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

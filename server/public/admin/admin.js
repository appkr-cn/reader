/* 书斋后台 —— 原生 JS，无构建。所有操作直接调用 /api/*，与前端共用同一套接口。 */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const S = {
  books: [],
  cats: [],
  setts: {},        // key -> { raw, type }
  dups: { groups: [], redundant: 0 },
  sel: new Set(),
  view: 'books',
  mode: 'db',
};

/* ---------------- 基础 ---------------- */

async function api(path, opt = {}) {
  const res = await fetch('/api' + path, opt);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error((data && data.error) || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const json = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

let toastTimer;
function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('err', isErr);
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('on');
    setTimeout(() => { el.hidden = true; }, 220);
  }, isErr ? 3600 : 2200);
}

const fmtBytes = (n) => {
  if (!n) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
};
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return String(iso).slice(0, 10);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const catName = (id) => (S.cats.find((c) => c.id === id) || {}).name || '暂未分类';

/* ---------------- 加载 ---------------- */

async function loadAll(silent = false) {
  try {
    const [books, cats, setts, dups, st] = await Promise.all([
      api('/books'),
      api('/categories'),
      api('/settings'),
      api('/books/duplicates'),
      api('/status'),
    ]);
    S.books = books;
    S.cats = cats;
    S.setts = Object.fromEntries(
      Object.entries(setts).map(([k, v]) => [k, {
        raw: typeof v === 'string' ? v : JSON.stringify(v, null, 2),
        type: typeof v === 'string' ? 'str' : 'json',
      }]),
    );
    S.dups = dups;
    S.mode = st.mode || 'db';
    S.sel = new Set([...S.sel].filter((id) => S.books.some((b) => b.id === id)));
    renderAll();
    if (!silent) toast(`已加载 ${S.books.length} 本书`);
  } catch (e) {
    toast('加载失败：' + e.message, true);
  }
}

function renderAll() {
  const chapters = S.books.reduce((n, b) => n + (b.chapterCount || 0), 0);
  $('#stats').innerHTML = `
    <span><b>${S.books.length}</b> 本书</span><i></i>
    <span><b>${chapters}</b> 章</span><i></i>
    <span><b>${S.cats.length}</b> 分类</span><i></i>
    <span class="mode ${S.mode === 'mock' ? 'mock' : ''}">${S.mode}</span>`;
  $('#n-books').textContent = S.books.length;
  $('#n-cats').textContent = S.cats.length;
  $('#n-dups').textContent = S.dups.groups.length;
  $('#foot-mode').textContent = `127.0.0.1:${location.port} · ${S.mode} · ${S.books.length} 本 / ${chapters} 章`;
  renderFilterOptions();
  renderBooks();
  renderCats();
  renderSetts();
  renderDups();
}

/* ---------------- 书库 ---------------- */

function renderFilterOptions() {
  const fc = $('#fcat');
  const keep = fc.value;
  fc.innerHTML = '<option value="all">全部分类</option>'
    + '<option value="none">暂未分类</option>'
    + S.cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  fc.value = [...fc.options].some((o) => o.value === keep) ? keep : 'all';

  const ff = $('#ffmt');
  const keepF = ff.value;
  const fmts = [...new Set(S.books.map((b) => b.format))].sort();
  ff.innerHTML = '<option value="all">全部格式</option>'
    + fmts.map((f) => `<option value="${f}">${esc(f)}</option>`).join('');
  ff.value = fmts.includes(keepF) ? keepF : 'all';

  const bc = $('#bulk-cat');
  bc.innerHTML = '<option value="">暂未分类</option>'
    + S.cats.filter((c) => c.name !== '全部书籍').map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

function visibleBooks() {
  const q = $('#q').value.trim().toLowerCase();
  const fc = $('#fcat').value;
  const ff = $('#ffmt').value;
  return S.books.filter((b) => {
    if (ff !== 'all' && b.format !== ff) return false;
    if (fc === 'none' && b.categoryId) return false;
    if (fc !== 'all' && fc !== 'none' && String(b.categoryId) !== fc) return false;
    if (!q) return true;
    return [b.title, b.author, b.fileName].some((v) => String(v || '').toLowerCase().includes(q));
  });
}

function renderBooks() {
  const rows = visibleBooks();
  const tb = $('#tbody-books');
  tb.innerHTML = rows.map((b) => {
    const ch = b.chapterCount || 0;
    const read = b.progressChapter > 0 || b.progressOffset > 0;
    return `<tr data-id="${b.id}" class="${S.sel.has(b.id) ? 'sel' : ''}">
      <td class="c-chk"><input type="checkbox" class="rowchk" ${S.sel.has(b.id) ? 'checked' : ''}></td>
      <td>
        <div class="tt">${esc(b.title)}</div>
        <div class="au">${esc(b.author || '未知作者')} <span class="file">· ${esc(b.fileName)}</span></div>
      </td>
      <td class="c-cat"><span class="dotcat ${b.categoryId ? '' : 'none'}">${esc(catName(b.categoryId))}</span></td>
      <td class="c-fmt"><span class="fmt">${esc(b.format)}</span></td>
      <td class="c-num">${ch}</td>
      <td class="c-prog">${read ? `第 ${b.progressChapter + 1} 章` : '<span class="hint">未读</span>'}</td>
      <td class="c-num">${fmtBytes(b.fileSize)}</td>
      <td class="c-date">${fmtDate(b.createdAt)}</td>
      <td class="c-act"><span class="rowact">
        <button class="btn mini" data-act="edit">编辑</button>
        <button class="btn mini" data-act="detail">详情</button>
        <button class="btn mini danger" data-act="del">删除</button>
      </span></td>
    </tr>`;
  }).join('');

  $('#books-empty').hidden = rows.length > 0;
  $('#chk-all').checked = rows.length > 0 && rows.every((b) => S.sel.has(b.id));
  renderBulk(rows.length);
}

function renderBulk(visibleCount) {
  const n = S.sel.size;
  $('#bulk').hidden = n === 0;
  $('#bulk-n').textContent = `已选 ${n} 本` + (n === visibleCount ? '' : `（共 ${visibleCount} 本可见）`);
}

/* ---------------- 分类 ---------------- */

function renderCats() {
  const counts = {};
  S.books.forEach((b) => { if (b.categoryId) counts[b.categoryId] = (counts[b.categoryId] || 0) + 1; });
  const tb = $('#tbody-cats');
  tb.innerHTML = S.cats.map((c, i) => `<tr data-id="${c.id}">
    <td class="c-num ord">${String(i + 1).padStart(2, '0')}</td>
    <td><input class="input name" data-act="rename" value="${esc(c.name)}" ${c.name === '全部书籍' ? 'disabled' : ''}></td>
    <td class="c-num">${counts[c.id] || 0}</td>
    <td class="c-act"><span class="rowact">
      <button class="btn mini" data-act="up" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="btn mini" data-act="down" ${i === S.cats.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="btn mini danger" data-act="del" ${c.name === '全部书籍' ? 'disabled' : ''}>删除</button>
    </span></td>
  </tr>`).join('');
}

/* ---------------- 设置 ---------------- */

function renderSetts() {
  const tb = $('#tbody-setts');
  const keys = Object.keys(S.setts).sort();
  tb.innerHTML = keys.map((k) => {
    const item = S.setts[k];
    if (k === 'siteIcon' || item.type === 'icon' || /^data:image\//.test(item.raw)) {
      return `<tr data-key="${esc(k)}">
        <td class="key">${esc(k)}</td>
        <td class="val"><div class="icon-row">
          <div class="icon-prev" style="background-image:url('${esc(item.raw)}')"></div>
          <button class="btn mini" data-act="icon">选择图片…</button>
          <button class="btn mini danger" data-act="icon-clear">清除</button>
          <span class="hint">裁成 128×128 PNG 后入库</span>
        </div></td>
        <td class="c-act"></td>
      </tr>`;
    }
    if (item.type === 'json' && /^[\[{]/.test(item.raw.trim())) {
      return `<tr data-key="${esc(k)}">
        <td class="key">${esc(k)}</td>
        <td class="val"><textarea class="input" rows="3" data-act="raw">${esc(item.raw)}</textarea></td>
        <td class="c-act"><button class="btn mini danger" data-act="drop">删除</button></td>
      </tr>`;
    }
    return `<tr data-key="${esc(k)}">
      <td class="key">${esc(k)}</td>
      <td class="val"><input class="input" data-act="raw" value="${esc(item.raw)}"></td>
      <td class="c-act"><button class="btn mini danger" data-act="drop">删除</button></td>
    </tr>`;
  }).join('');
}

/* ---------------- 重复 ---------------- */

function renderDups() {
  const { groups, redundant } = S.dups;
  $('#dups-sum').textContent = groups.length
    ? `${groups.length} 组重复，多余 ${redundant} 本（按文件内容 SHA-256 判定，同名不同内容不算）`
    : '没有重复的书';
  if (!groups.length) {
    $('#dups-list').innerHTML = `<div class="empty-card">
      <b>没有重复的书</b>
      判重只看文件内容（SHA-256），改名、换扩展名都拦得住；同名不同内容不算重复。
    </div>`;
    return;
  }
  $('#dups-list').innerHTML = groups.map((g) => `
    <div class="dup" data-hash="${esc(g.contentHash)}">
      <div class="dup-h">
        <b>${g.count} 本内容相同</b>
        <span class="hash">${esc(g.contentHash.slice(0, 16))}…</span>
        <span class="grow"></span>
        <button class="btn mini" data-act="keep-first">删除其余 ${g.count - 1} 本</button>
      </div>
      ${g.books.map((b, i) => `<div class="dup-i">
        ${i === 0 ? '<span class="keep">保留</span>' : '<span class="keep" style="opacity:.4">重复</span>'}
        <span>${esc(b.title)}</span>
        <span class="hint">${esc(b.author || '未知作者')}</span>
        <span class="fmt">${esc(b.format)}</span>
        <span class="hint">${fmtDate(b.createdAt)}</span>
        <span class="grow"></span>
        <button class="btn mini danger" data-act="del" data-id="${b.id}">删除</button>
      </div>`).join('')}
    </div>`).join('');
}

/* ---------------- 弹层 ---------------- */

const modal = $('#modal');
function openModal(html, wide = false) {
  modal.classList.toggle('wide', wide);
  $('#modal-in').innerHTML = html;
  modal.showModal();
  $$('[data-close]', modal).forEach((b) => { b.onclick = () => modal.close(); });
}
function closeModal() { modal.close(); }

/* 编辑一本：书名 / 作者 / 分类 / 推荐语 / 进度 */
function openEdit(id) {
  const b = S.books.find((x) => x.id === id);
  if (!b) return;
  openModal(`
    <div class="mh">
      <div><h3>编辑书目</h3><div class="sub">${esc(b.format)} · ${esc(b.fileName)}</div></div>
      <button class="btn ghost x" data-close type="button">关闭</button>
    </div>
    <div class="field"><label>书名</label><input class="input" id="e-title" value="${esc(b.title)}"></div>
    <div class="field"><label>作者</label><input class="input" id="e-author" value="${esc(b.author || '')}"></div>
    <div class="field"><label>分类</label>
      <select class="input" id="e-cat">
        <option value="">暂未分类</option>
        ${S.cats.filter((c) => c.name !== '全部书籍').map((c) => `<option value="${c.id}" ${c.id === b.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
    </div>
    <div class="field" style="align-items:start"><label>推荐语</label>
      <textarea class="input" id="e-rec" rows="3" placeholder="书架选中时右侧信息区展示">${esc(b.recommendation || '')}</textarea>
    </div>
    <div class="field"><label>阅读进度</label>
      <div class="grid2">
        <div class="unit"><input class="input" id="e-ch" type="number" min="0" max="${Math.max(0, (b.chapterCount || 1) - 1)}" value="${b.progressChapter || 0}" title="章节索引，从 0 开始"><span>章</span></div>
        <div class="unit"><input class="input" id="e-off" type="number" min="0" value="${b.progressOffset || 0}" title="章内偏移"><span>偏移</span></div>
      </div>
    </div>
    <div class="hint">章节索引从 0 开始；两端都改为 0 即「未读」。</div>
    <div class="mf">
      <button class="btn ghost" data-close type="button">取消</button>
      <button class="btn primary" id="e-save" type="button">保存</button>
    </div>
  `);
  $('#e-save').onclick = async () => {
    const title = $('#e-title').value.trim();
    if (!title) return toast('书名不能为空', true);
    try {
      await api(`/books/${id}`, json('PUT', {
        title,
        author: $('#e-author').value.trim(),
        categoryId: $('#e-cat').value || null,
        recommendation: $('#e-rec').value,
      }));
      await api(`/books/${id}/progress`, json('PUT', {
        chapter: Number($('#e-ch').value) || 0,
        offset: Number($('#e-off').value) || 0,
      }));
      closeModal();
      await loadAll(true);
      toast('已保存');
    } catch (e) { toast('保存失败：' + e.message, true); }
  };
}

/* 详情：元信息 + 目录 + 正文预览 */
async function openDetail(id) {
  openModal(`
    <div class="mh">
      <div><h3>读取中…</h3></div>
      <button class="btn ghost x" data-close type="button">关闭</button>
    </div>
  `, true);
  let b;
  try { b = await api(`/books/${id}`); } catch (e) { closeModal(); return toast(e.message, true); }

  openModal(`
    <div class="mh">
      <div>
        <h3>${esc(b.title)}</h3>
        <div class="sub">${esc(b.author || '未知作者')} · ${esc(b.format)} · ${b.sectionCount} 章</div>
      </div>
      <button class="btn ghost x" data-close type="button">关闭</button>
    </div>
    <div class="meta-grid">
      <div><span>格式</span><b>${esc(b.format)}</b></div>
      <div><span>版式</span><b>${esc(b.rendition || '—')}</b></div>
      <div><span>页数</span><b>${b.pageCount || '—'}</b></div>
      <div><span>大小</span><b>${fmtBytes(b.fileSize)}</b></div>
      <div><span>分类</span><b>${esc(catName(b.categoryId))}</b></div>
      <div><span>导入</span><b>${fmtDate(b.createdAt)}</b></div>
      <div><span>指纹</span><b>${esc((b.contentHash || '').slice(0, 10) || '—')}</b></div>
      <div><span>进度</span><b>${b.progressChapter + 1} / ${b.sectionCount}</b></div>
    </div>
    <div class="grid2" style="grid-template-columns:300px minmax(0,1fr);align-items:start">
      <div class="toc-list" id="d-toc">
        ${b.chapters.map((c) => `<button class="toc-item" type="button" data-i="${c.index}">
          <i>${String(c.index + 1).padStart(2, '0')}</i><span>${esc(c.title)}</span></button>`).join('')}
      </div>
      <pre class="sec-body" id="d-body">点左侧章节看正文</pre>
    </div>
    <div class="mf">
      <button class="btn ghost" type="button" id="d-copy">复制 ID</button>
      <button class="btn" type="button" id="d-edit">编辑</button>
      <button class="btn danger" type="button" id="d-del">删除这本书</button>
    </div>
  `, true);

  const bodyEl = $('#d-body');
  $$('#d-toc .toc-item').forEach((btn) => {
    btn.onclick = async () => {
      $$('#d-toc .toc-item').forEach((x) => x.classList.remove('on'));
      btn.classList.add('on');
      bodyEl.textContent = '加载中…';
      try {
        const sec = await api(`/books/${id}/sections/${btn.dataset.i}`);
        const text = (sec.text && sec.text.trim()) || (sec.body || []).join('\n\n') || '（本节无文本，可能是纯图页）';
        bodyEl.textContent = `${sec.title}\n\n${text}`;
        bodyEl.scrollTop = 0;
      } catch (e) { bodyEl.textContent = '加载失败：' + e.message; }
    };
  });
  const firstToc = $('#d-toc .toc-item');
  if (firstToc) firstToc.click();

  $('#d-copy').onclick = () => {
    navigator.clipboard?.writeText(b.id).then(() => toast('ID 已复制'), () => toast(b.id));
  };
  $('#d-edit').onclick = () => { closeModal(); openEdit(id); };  $('#d-del').onclick = async () => {
    if (!confirm(`删除《${b.title}》？原文件与解析缓存会一起删掉。`)) return;
    try {
      await api(`/books/${id}`, { method: 'DELETE' });
      closeModal();
      await loadAll(true);
      toast('已删除');
    } catch (e) { toast('删除失败：' + e.message, true); }
  };
}

/* ---------------- 导入 / 批量 / 重新识别 ---------------- */

async function importFiles(files) {
  if (!files.length) return;
  const force = $('#force').checked;
  const cat = $('#fcat').value;
  const categoryId = /^\d+$/.test(cat) ? Number(cat) : '';
  const ok = [], dup = [], bad = [];

  const btn = $('#btn-import');
  btn.disabled = true;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    btn.textContent = `导入 ${i + 1}/${files.length}`;
    const fd = new FormData();
    fd.append('file', f);
    if (force) fd.append('force', 'true');
    if (categoryId) fd.append('categoryId', String(categoryId));
    try {
      const r = await api('/books/import', { method: 'POST', body: fd });
      ok.push(r.title);
    } catch (e) {
      if (e.status === 409) dup.push(e.data?.duplicateOf?.title || f.name);
      else bad.push(`${f.name}：${e.message}`);
    }
  }
  btn.disabled = false;
  btn.textContent = '导入文件';
  $('#file').value = '';

  await loadAll(true);
  const parts = [];
  if (ok.length) parts.push(`成功 ${ok.length} 本`);
  if (dup.length) parts.push(`重复跳过 ${dup.length} 本`);
  if (bad.length) parts.push(`失败 ${bad.length} 本`);
  toast(parts.join(' · ') || '没有可导入的文件', bad.length > 0);
  if (bad.length) console.warn('导入失败明细：', bad, '重复：', dup);
}

async function batch(action, payload = {}) {
  const ids = [...S.sel];
  if (!ids.length) return;
  try {
    const r = await api('/books/batch', json('POST', { action, ids, ...payload }));
    S.sel.clear();
    await loadAll(true);
    toast(action === 'delete'
      ? `已删除 ${r.removed} 本`
      : `已移动 ${r.moved} 本到「${catName(r.categoryId)}」`);
  } catch (e) { toast('操作失败：' + e.message, true); }
}

async function reidentify() {
  const ids = [...S.sel];
  const scope = ids.length ? `选中的 ${ids.length} 本` : `全部 ${S.books.length} 本`;
  if (!confirm(`重新识别${scope}的书名与作者？\n会读取原文件重新推断，手动改过的书默认跳过。`)) return;
  try {
    const r = await api('/books/reidentify', json('POST', ids.length ? { ids } : {}));
    await loadAll(true);
    toast(`共 ${r.total} 本：更新 ${r.changed} · 跳过 ${r.skipped}`);
    if (r.changes?.length) {
      const changed = r.changes.filter((c) => c.after);
      if (changed.length) {
        openModal(`
          <div class="mh"><div><h3>重新识别结果</h3><div class="sub">${changed.length} 本有变化</div></div>
          <button class="btn ghost x" data-close type="button">关闭</button></div>
          <div class="table-wrap" style="max-height:52vh">
            <table class="tbl"><thead><tr><th>原</th><th>新</th></tr></thead><tbody>
              ${changed.map((c) => `<tr><td>${esc(c.before.title)}<div class="au">${esc(c.before.author || '—')}</div></td>
                <td>${esc(c.after.title)}<div class="au">${esc(c.after.author || '—')}</div></td></tr>`).join('')}
            </tbody></table>
          </div>
          <div class="mf"><button class="btn primary" data-close type="button">好</button></div>
        `, true);
      }
    }
  } catch (e) { toast('重新识别失败：' + e.message, true); }
}

/* ---------------- 图标处理 ---------------- */

function pickImage() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      // 等比铺满再居中裁切，避免非正方形图标被拉扁
      const scale = Math.max(size / img.width, size / img.height);
      const w = img.width * scale, h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const dataUrl = canvas.toDataURL('image/png');
      S.setts.siteIcon = { raw: dataUrl, type: 'icon' };
      renderSetts();
      toast('图标已载入，点「保存全部」生效');
    };
    img.onerror = () => toast('这个图片读不出来', true);
    img.src = URL.createObjectURL(file);
  };
  input.click();
}

/* ---------------- 事件绑定 ---------------- */

$('#btn-refresh').onclick = () => loadAll();

$('#btn-theme').onclick = () => {
  const next = document.documentElement.dataset.ui === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.ui = next;
  try { localStorage.setItem('admin-ui', next); } catch {}
};
try {
  const saved = localStorage.getItem('admin-ui');
  if (saved) document.documentElement.dataset.ui = saved;
} catch {}

/* 标签页 */
$('#tabs').onclick = (e) => {
  const btn = e.target.closest('button[data-view]');
  if (!btn) return;
  S.view = btn.dataset.view;
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b === btn));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + S.view));
};

/* 筛选 */
$('#q').oninput = renderBooks;
$('#fcat').onchange = renderBooks;
$('#ffmt').onchange = renderBooks;

/* 全选 */
$('#chk-all').onchange = (e) => {
  const rows = visibleBooks();
  if (e.target.checked) rows.forEach((b) => S.sel.add(b.id));
  else rows.forEach((b) => S.sel.delete(b.id));
  renderBooks();
};

/* 表格行操作 */
$('#tbody-books').onclick = async (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const id = tr.dataset.id;
  const act = e.target.dataset.act;
  if (e.target.classList.contains('rowchk')) {
    if (e.target.checked) S.sel.add(id); else S.sel.delete(id);
    renderBooks();
    return;
  }
  if (act === 'edit') return openEdit(id);
  if (act === 'detail') return openDetail(id);
  if (act === 'del') {
    const b = S.books.find((x) => x.id === id);
    if (!confirm(`删除《${b?.title || id}》？原文件与解析缓存会一起删掉。`)) return;
    try {
      await api(`/books/${id}`, { method: 'DELETE' });
      S.sel.delete(id);
      await loadAll(true);
      toast('已删除');
    } catch (err) { toast('删除失败：' + err.message, true); }
  }
};

/* 批量 */
$('#bulk-clear').onclick = () => { S.sel.clear(); renderBooks(); };
$('#bulk-move').onclick = () => {
  const v = $('#bulk-cat').value;
  batch('move', { categoryId: v === '' ? null : Number(v) });
};
$('#bulk-del').onclick = () => {
  if (!confirm(`删除选中的 ${S.sel.size} 本？原文件与解析缓存会一起删掉，不可恢复。`)) return;
  batch('delete');
};

/* 导入 / 重新识别 */
$('#btn-import').onclick = () => $('#file').click();
$('#file').onchange = (e) => importFiles([...e.target.files]);
$('#btn-reid').onclick = reidentify;

/* 拖拽导入 */
['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => {
  if (![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault();
}));
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer.files?.length) return;
  e.preventDefault();
  if (!S.books.length && S.view !== 'books') return;
  importFiles([...e.dataTransfer.files]);
});

/* 分类 */
$('#btn-add-cat').onclick = async () => {
  const name = $('#new-cat').value.trim();
  if (!name) return toast('分类名不能为空', true);
  try {
    await api('/categories', json('POST', { name }));
    $('#new-cat').value = '';
    await loadAll(true);
    toast('已新增分类');
  } catch (e) { toast('新增失败：' + e.message, true); }
};
$('#new-cat').onkeydown = (e) => { if (e.key === 'Enter') $('#btn-add-cat').click(); };

$('#tbody-cats').onclick = async (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const id = Number(tr.dataset.id);
  const act = e.target.dataset.act;
  const idx = S.cats.findIndex((c) => c.id === id);
  try {
    if (act === 'up' || act === 'down') {
      const swap = act === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= S.cats.length) return;
      const order = S.cats.map((c) => c.id);
      [order[idx], order[swap]] = [order[swap], order[idx]];
      await api('/categories/reorder', json('PUT', { ids: order }));
      await loadAll(true);
      return;
    }
    if (act === 'del') {
      const c = S.cats[idx];
      const n = S.books.filter((b) => b.categoryId === id).length;
      if (!confirm(`删除分类「${c.name}」？${n ? `其中 ${n} 本书会变成暂未分类（书不删）。` : ''}`)) return;
      await api(`/categories/${id}`, { method: 'DELETE' });
      await loadAll(true);
      toast('已删除分类');
    }
  } catch (err) { toast('操作失败：' + err.message, true); }
};

$('#tbody-cats').onchange = async (e) => {
  if (e.target.dataset.act !== 'rename') return;
  const tr = e.target.closest('tr[data-id]');
  const id = Number(tr.dataset.id);
  const name = e.target.value.trim();
  const old = S.cats.find((c) => c.id === id)?.name;
  if (!name || name === old) { e.target.value = old || ''; return; }
  try {
    await api(`/categories/${id}`, json('PUT', { name }));
    await loadAll(true);
    toast('已重命名');
  } catch (err) { toast('重命名失败：' + err.message, true); e.target.value = old || ''; }
};

/* 设置 */
$('#tbody-setts').oninput = (e) => {
  const tr = e.target.closest('tr[data-key]');
  if (!tr) return;
  const item = S.setts[tr.dataset.key];
  if (!item) return;
  item.raw = e.target.value;
  if (item.type !== 'icon') item.type = tr.querySelector('textarea') ? 'json' : 'str';
};

$('#tbody-setts').onclick = async (e) => {
  const tr = e.target.closest('tr[data-key]');
  if (!tr) return;
  const key = tr.dataset.key;
  const act = e.target.dataset.act;
  if (act === 'icon') return pickImage();
  if (act === 'icon-clear') {
    S.setts[key] = { raw: '', type: 'icon' };
    renderSetts();
    toast('已清空图标，保存后生效');
    return;
  }
  if (act === 'drop') {
    if (!confirm(`从库里删除设置项「${key}」？前端读到空值会退回默认样式。`)) return;
    try {
      await api(`/settings/${encodeURIComponent(key)}`, { method: 'DELETE' });
      delete S.setts[key];
      await loadAll(true);
      toast('已删除该设置项');
    } catch (err) { toast('删除失败：' + err.message, true); }
  }
};

$('#btn-add-key').onclick = () => {
  const k = $('#new-key').value.trim();
  const v = $('#new-val').value;
  if (!k) return toast('键名不能为空', true);
  let type = 'str', raw = v;
  const t = v.trim();
  if (t.startsWith('{') || t.startsWith('[') || t === 'true' || t === 'false' || t === 'null' || /^-?\d+(\.\d+)?$/.test(t)) {
    try { JSON.parse(t); type = 'json'; raw = JSON.stringify(JSON.parse(t), null, 2); } catch {}
  }
  S.setts[k] = { raw, type };
  $('#new-key').value = '';
  $('#new-val').value = '';
  renderSetts();
};

$('#btn-save-setts').onclick = async () => {
  const payload = {};
  for (const [k, item] of Object.entries(S.setts)) {
    if (item.type === 'json') {
      try { payload[k] = JSON.parse(item.raw); }
      catch { return toast(`「${k}」不是合法 JSON`, true); }
    } else {
      payload[k] = item.raw;
    }
  }
  try {
    await api('/settings', json('PUT', payload));
    await loadAll(true);
    toast('设置已保存');
  } catch (e) { toast('保存失败：' + e.message, true); }
};

/* 重复 */
$('#btn-dups-refresh').onclick = async () => {
  try {
    S.dups = await api('/books/duplicates');
    renderDups();
    $('#n-dups').textContent = S.dups.groups.length;
    toast('已重新扫描');
  } catch (e) { toast(e.message, true); }
};
$('#dups-list').onclick = async (e) => {
  const group = e.target.closest('.dup');
  if (!group) return;
  const g = S.dups.groups.find((x) => x.contentHash === group.dataset.hash);
  if (!g) return;
  const act = e.target.dataset.act;
  try {
    if (act === 'del') {
      const id = e.target.dataset.id;
      const b = g.books.find((x) => x.id === id);
      if (!confirm(`删除《${b?.title || id}》？`)) return;
      await api(`/books/${id}`, { method: 'DELETE' });
    } else if (act === 'keep-first') {
      const ids = g.books.slice(1).map((b) => b.id);
      if (!confirm(`保留《${g.books[0].title}》，删除其余 ${ids.length} 本？`)) return;
      await api('/books/batch', json('POST', { action: 'delete', ids }));
    } else return;
    await loadAll(true);
    toast('已处理');
  } catch (err) { toast('操作失败：' + err.message, true); }
};

/* 弹层里按 Esc 或点遮罩关闭 */
modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

/* 启动 */
loadAll(true);

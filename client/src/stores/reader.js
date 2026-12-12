import { defineStore } from 'pinia';
import { api } from '../api';

// 虚拟导航入口：收纳 categoryId 为 NULL 的未归类书，不在后端分类表落记录
const UNCATEGORIZED = { id: -1, name: '暂未分类' };

const DEFAULT_SETTINGS = {
  theme: 'eyeCare',
  // 正文文字搭配 V2：serif 宋体 / sans 黑体 / kai 楷体（见 docs/typography.md）
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.8,
  sidebarCollapsed: false,
  // 正文区排版：栏宽 / 左右内边距 / 段距 / 首行缩进 / 对齐 / 版式 / 双页 / 目录开合
  measure: 720,
  padX: 46,
  paraGap: 14,
  indent: '2em',
  align: 'justify',
  flow: 'paginated',
  doublePage: false,
  tocOpen: true,
  // 站点标识：侧栏顶部品牌 + 浏览器标题 / 图标。icon 为空时用名称首字
  siteName: '书斋',
  siteIcon: '',
};

export const useReaderStore = defineStore('reader', {
  state: () => ({
    categories: [],
    books: [],
    // 页面：library（书架宫格 / 发现） | reader（阅读）
    pane: 'library',
    // 书架页的两个形态：书架宫格 / 发现（3D 书架）——纯展示，不决定导航归属
    libraryView: 'discover',
    // 导航归属：true = 发现主页（#0 发现），false = 某个分类页。与 libraryView 完全解耦
    homeNav: true,
    _activeCategory: 1,
    currentBook: null,
    currentChapter: 0,
    currentPage: 0,
    pageTotal: 1,
    restorePage: null,
    // 按需加载的正文缓存：`${bookId}:${index}` -> section
    sections: {},
    pending: {},
    settings: { ...DEFAULT_SETTINGS },
    loading: false,
    importing: false,
    importHint: '',
  }),

  getters: {
    activeCategoryId: (s) => s._activeCategory ?? 1,
    uncategorized: () => UNCATEGORIZED,
    visibleBooks(state) {
      const id = state._activeCategory ?? 1;
      if (!id || id === 1) return state.books;
      if (id === UNCATEGORIZED.id) return state.books.filter((b) => b.categoryId == null);
      return state.books.filter((b) => b.categoryId === id);
    },
    // 书架页（宫格 / 发现）是否展示
    libraryActive() {
      return this.pane === 'library';
    },
    chapters() {
      return this.currentBook?.chapters || [];
    },
    chapterMeta() {
      return this.chapters[this.currentChapter] || null;
    },
    // 当前章正文（按需加载后才有 body/notes）
    chapter() {
      if (!this.currentBook) return null;
      return this.sections[`${this.currentBook.id}:${this.currentChapter}`] || null;
    },
    chapterTitle() {
      return this.chapter?.title || this.chapterMeta?.title || '';
    },
    // 阅读形态：reflowable / fixed / slides。旧骨架的 pre-paginated 归一成 fixed
    rendition() {
      const b = this.currentBook;
      const raw = b?.rendition || b?.skeleton?.rendition || '';
      if (raw === 'pre-paginated') return 'fixed';
      if (raw === 'fixed' || raw === 'slides' || raw === 'reflowable') return raw;
      return b?.sourceType === 'pdf-image' ? 'fixed' : 'reflowable';
    },
    isImageBook() {
      return this.rendition === 'fixed';
    },
    isSlides() {
      return this.rendition === 'slides';
    },
    // 全书阅读进度 0-100：已完成章节 + 本章当前页占比
    overallProgress() {
      const total = this.chapters.length;
      if (!total) return 0;
      const pageRatio = (this.currentPage + 1) / this.pageTotal;
      return Math.min(100, Math.round((this.currentChapter + pageRatio) / total * 100));
    },
  },

  actions: {
    async init() {
      this.loading = true;
      try {
        const [cats, books, settings] = await Promise.all([
          api.categories.list(), api.books.list(), api.settings.get(),
        ]);
        this.categories = cats;
        this.books = books;
        this.settings = { ...DEFAULT_SETTINGS, ...settings };
        this.applySettings();
        // 主页固定落在「发现」版面：不再自动打开第一本书
        if (!books.length) {
          this.pane = 'library';
          this.currentBook = null;
          this.homeNav = true;
          this._activeCategory = 1;
          this.libraryView = 'discover';
        } else if (!this.currentBook) {
          this.pane = 'library';
          this.homeNav = true;
          this._activeCategory = 1;
          this.libraryView = 'discover';
        }
      } finally {
        this.loading = false;
      }
    },

    // 左侧分类：进入该分类的书架宫格（不直接开书）
    browseCategory(id) {
      this._activeCategory = id;
      this.pane = 'library';
      this.homeNav = false;
      this.libraryView = 'grid';
    },

    // 回到主页：发现版面 + 全部书籍。只由品牌图标 / 左侧 #0 发现 / 阅读页返回调用；
    // 位置面包屑已是纯文本，不再挂这个跳转。
    goHome() {
      this.pane = 'library';
      this.homeNav = true;
      this.libraryView = 'discover';
      this._activeCategory = 1;
    },

    // 纯形态切换：只改「当前导航页里书怎么摆」（宫格 / 书架＝横排书脊）。
    // 绝不触碰 homeNav / _activeCategory，所以左侧高亮、面包屑、栏目标题都不会跳页。
    setView(view = 'discover') {
      this.pane = 'library';
      this.libraryView = view === 'discover' ? 'discover' : 'grid';
    },

    async openBook(id) {
      const book = await api.books.get(id);
      this.currentBook = book;
      this.pane = 'reader';
      const lastIndex = Math.max((book.chapters?.length || 1) - 1, 0);
      this.currentChapter = Math.min(book.progressChapter || 0, lastIndex);
      this.currentPage = 0;
      this.pageTotal = 1;
      await this.loadSection(this.currentChapter);
      // 恢复到上次读到的页：页数要到正文渲染后才知道，这里先记下，由正文组件夹紧
      this.restorePage = Math.max(0, book.progressOffset || 0);
    },

    // 按需加载单节正文，成功/失败都写缓存，避免反复请求
    async loadSection(index) {
      const book = this.currentBook;
      if (!book) return null;
      const key = `${book.id}:${index}`;
      if (this.sections[key]) return this.sections[key];
      if (this.pending[key]) return this.pending[key];
      const req = api.books.section(book.id, index)
        .then(section => { this.sections[key] = section; return section; })
        .catch(err => {
          this.sections[key] = {
            index, title: book.chapters?.[index]?.title || '', body: [], notes: [], error: err.message,
          };
          return this.sections[key];
        })
        .finally(() => { delete this.pending[key]; });
      this.pending[key] = req;
      return req;
    },

    async gotoChapter(index) {
      if (!this.currentBook) return;
      const total = this.chapters.length;
      const target = Math.max(0, Math.min(index, total - 1));
      if (target === this.currentChapter && this.chapter) return;
      this.currentChapter = target;
      this.currentPage = 0;
      this.pageTotal = 1;
      await this.loadSection(target);
      await this.saveProgress();
    },

    nextChapter() { return this.gotoChapter(this.currentChapter + 1); },
    prevChapter() { return this.gotoChapter(this.currentChapter - 1); },

    // 章内翻页，只在本章范围内夹紧；换章由目录与章节按钮负责
    async gotoPage(index) {
      if (!this.currentBook) return;
      const target = Math.max(0, Math.min(index, this.pageTotal - 1));
      if (target === this.currentPage) return;
      this.currentPage = target;
      await this.saveProgress();
    },

    setPageTotal(total) {
      this.pageTotal = Math.max(1, total);
      if (this.currentPage > this.pageTotal - 1) {
        this.currentPage = this.pageTotal - 1;
        this.saveProgress();
      }
    },

    // 正文首次测出页数后，恢复上次阅读位置
    applyRestorePage() {
      if (this.restorePage == null) return;
      const target = Math.max(0, Math.min(this.restorePage, this.pageTotal - 1));
      this.restorePage = null;
      if (target !== this.currentPage) {
        this.currentPage = target;
        this.saveProgress();
      }
    },

    async saveProgress(page = this.currentPage) {
      if (!this.currentBook) return;
      this.currentPage = page;
      await api.books.progress(this.currentBook.id, this.currentChapter, page);
    },

    // 导入完成后原地刷新书库，保留当前分类 / 视图 / 阅读位置。
    // 不再 window.location.reload()：整页刷新会把导航状态重置回默认主页。
    async importBook(file, meta) {
      this.importing = true;
      this.importHint = '正在解析文件、建立目录与骨架…';
      try {
        const result = await api.books.import(file, meta);
        this.importHint = '解析完成，正在刷新书库…';
        this.books = await api.books.list();
        // 让「解析完成」反馈短暂停留，避免提示一闪而过
        await new Promise(resolve => setTimeout(resolve, 600));
        return result;
      } finally {
        this.importing = false;
        this.importHint = '';
      }
    },

    // 批量导入整理台确认后调用：逐本解析入库，逐本更新进度，最后只刷新一次书库。
    // 单本失败不阻断其余导入，返回成功数与失败清单供 UI 提示。
    async importBooks(items) {
      const list = Array.isArray(items) ? items : [];
      if (!list.length) return { total: 0, imported: 0, skipped: [], failed: [] };
      this.importing = true;
      const failed = [];
      const skipped = [];
      let imported = 0;
      try {
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          this.importHint = `正在解析文件、建立目录与骨架（第 ${i + 1} / ${list.length} 本：${it.title || it.fileName || ''}）…`;
          try {
            await api.books.import(it.file, {
              title: it.title,
              author: it.author,
              categoryId: it.categoryId,
              recommendation: it.recommendation,
              ...(it.force ? { force: 'true' } : {}),
            });
            imported++;
          } catch (err) {
            // 后端判重命中不是「失败」：单独归入跳过清单，避免和解析失败混在一起
            if (err.code === 'duplicate') {
              skipped.push({
                name: it.title || it.fileName || '未命名',
                existing: err.duplicateOf?.title || '',
              });
            } else {
              failed.push({ name: it.title || it.fileName || '未命名', error: err.message });
            }
          }
        }
        this.importHint = '解析完成，正在刷新书库…';
        this.books = await api.books.list();
        // 让「解析完成」反馈短暂停留，避免提示一闪而过
        await new Promise(resolve => setTimeout(resolve, 600));
        return { total: list.length, imported, skipped, failed };
      } finally {
        this.importing = false;
        this.importHint = '';
      }
    },

    async removeBook(id) {
      await api.books.remove(id);
      if (this.currentBook?.id === id) {
        this.currentBook = null;
        this.currentChapter = 0;
      }
      await this.init();
      // 删除后回到发现主页，避免停在空阅读页
      this.goHome();
    },

    // 书目编辑台保存后刷新书库快照：只更新列表与当前书的展示字段，
    // 不重置 pane / 导航 / 阅读位置，避免「改个推荐语就跳回主页」
    async refreshBooks() {
      this.books = await api.books.list();
      if (this.currentBook) {
        const fresh = this.books.find(b => b.id === this.currentBook.id);
        if (fresh) {
          this.currentBook = {
            ...this.currentBook,
            title: fresh.title,
            author: fresh.author,
            recommendation: fresh.recommendation || '',
            categoryId: fresh.categoryId,
          };
        }
      }
      return this.books;
    },

    async renameBook(id, title) {
      await api.books.update(id, { title });
      await this.init();
      if (this.currentBook?.id === id) await this.openBook(id);
    },

    // 书架批量管理：一次请求删一批 / 移一批，随后刷新书库列表
    async batchBooks(action, ids, categoryId = null) {
      const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
      if (!list.length) return { ok: true, total: 0 };
      const result = await api.books.batch({ action, ids: list, categoryId });
      this.books = await api.books.list();
      if (this.currentBook && action === 'delete' && list.includes(this.currentBook.id)) {
        this.currentBook = null;
        this.currentChapter = 0;
      }
      return result;
    },

    // 重新识别书名 / 作者，完成后刷新书库与当前书
    async reidentifyBooks(payload = {}) {
      const result = await api.books.reidentify(payload);
      this.books = await api.books.list();
      if (this.currentBook) {
        const fresh = this.books.find(b => b.id === this.currentBook.id);
        if (fresh) {
          this.currentBook = { ...this.currentBook, title: fresh.title, author: fresh.author };
        }
      }
      return result;
    },

    async renameCategory(id, name) {
      await api.categories.rename(id, name);
      this.categories = await api.categories.list();
    },

    async removeCategory(id) {
      await api.categories.remove(id);
      if (this._activeCategory === id) this._activeCategory = 1;
      await this.init();
    },

    async addCategory(name) {
      await api.categories.create(name);
      this.categories = await api.categories.list();
    },

    async reorderCategories(ids) {
      await api.categories.reorder(ids);
      this.categories = await api.categories.list();
    },

    async updateSetting(key, value) {
      this.settings[key] = value;
      this.applySettings();
      await api.settings.save({ [key]: value });
    },

    // 站点标识：名称与图标一起写，避免两次 PUT 出现「名字变了图标没变」的中间态
    async saveSite({ siteName, siteIcon }) {
      this.settings.siteName = siteName;
      this.settings.siteIcon = siteIcon;
      this.applySettings();
      await api.settings.save({ siteName, siteIcon });
    },

    applySettings() {
      const s = this.settings;
      const root = document.documentElement;
      root.dataset.theme = s.theme;
      // 字体链由 typography.css 按 data-font 切换；旧库没有该设置时回落宋体
      root.dataset.font = ['serif', 'sans', 'kai'].includes(s.fontFamily) ? s.fontFamily : 'serif';
      // 应用外壳明暗跟随阅读主题，但使用独立的 --app-* 令牌（阅读主题颜色保持原样）
      root.dataset.ui = (s.theme === 'yabei' || s.theme === 'dark') ? 'dark' : 'light';
      root.style.setProperty('--reader-font-size', `${s.fontSize}px`);
      root.style.setProperty('--reader-line-height', s.lineHeight);
      root.style.setProperty('--measure', `${s.measure}px`);
      root.style.setProperty('--pad-x', `${s.padX}px`);
      root.style.setProperty('--para-gap', `${s.paraGap}px`);
      root.style.setProperty('--indent', s.indent);
      root.style.setProperty('--align', s.align);
      this.applySite();
    },

    // 站点标识联动浏览器：标签页标题用站点名，图标用自定义图（没有就回落内置 favicon）
    applySite() {
      const name = String(this.settings.siteName || '').trim() || '书斋';
      const icon = String(this.settings.siteIcon || '');
      document.title = name;
      let link = document.head.querySelector('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.type = icon ? 'image/png' : 'image/svg+xml';
      link.href = icon || '/favicon.svg';
    },
  },
});

import { defineStore } from 'pinia';
import { api } from '../api';

const DEFAULT_SETTINGS = {
  theme: 'eyeCare',
  fontSize: 18,
  lineHeight: 1.9,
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
};

export const useReaderStore = defineStore('reader', {
  state: () => ({
    categories: [],
    books: [],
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
    visibleBooks(state) {
      const id = state._activeCategory ?? 1;
      if (!id || id === 1) return state.books;
      return state.books.filter((b) => b.categoryId === id);
    },
    // 初始页：显式选择「初始页」或当前分类没有书籍时展示
    homeActive() {
      if (this._activeCategory === 'home') return true;
      return this.visibleBooks.length === 0;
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
    isImageBook() {
      return this.currentBook?.sourceType === 'pdf-image';
    },
    // 全书阅读进度 0-100：已完成章节 + 本章当前页占比
    overallProgress() {
      const total = this.chapters.length;
      if (!total) return 0;
      const pageRatio = (this.currentPage + 1) / this.pageTotal;
      return Math.min(100, Math.round((this.currentChapter + pageRatio) / total * 100));
    },
    // 本章阅读进度 0-100：按「已读页数 / 本章总页数」计算
    chapterProgress() {
      return Math.round((this.currentPage + 1) / this.pageTotal * 100);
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
        if (books.length) await this.openBook(books[0].id);
      } finally {
        this.loading = false;
      }
    },

    setCategory(id) {
      this._activeCategory = id;
      if (!this.homeActive && !this.currentBook && this.visibleBooks.length) {
        this.openBook(this.visibleBooks[0].id);
      }
    },

    // 回到初始页：不进入任何书籍，直接展示居中导入入口
    goHome() {
      this._activeCategory = 'home';
      this.currentBook = null;
      this.currentChapter = 0;
      this.currentPage = 0;
      this.pageTotal = 1;
    },

    async openBook(id) {
      const book = await api.books.get(id);
      this.currentBook = book;
      const lastIndex = Math.max((book.chapters?.length || 1) - 1, 0);
      this.currentChapter = Math.min(book.progressChapter || 0, lastIndex);
      this.currentPage = 0;
      this.pageTotal = 1;
      await this.loadSection(this.currentChapter);
      // 恢复到上次读到的页：页数要到正文渲染后才知道，这里先记下，由正文组件夹紧
      this.restorePage = Math.max(0, book.progressOffset || 0);
    },

    // 从首页书架打开书籍：先退出初始页模式，避免空分类继续停留首页
    async openFromHome(id) {
      if (this.homeActive) this._activeCategory = 1;
      return this.openBook(id);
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
    nextPage() { return this.gotoPage(this.currentPage + 1); },
    prevPage() { return this.gotoPage(this.currentPage - 1); },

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

    async importBook(file, meta) {
      this.importing = true;
      this.importHint = '正在解析文件、建立目录与骨架…';
      try {
        const result = await api.books.import(file, meta);
        this.importHint = '解析完成，正在刷新页面…';
        await new Promise(resolve => setTimeout(resolve, 700));
        window.location.reload();
        return result;
      } catch (e) {
        this.importing = false;
        this.importHint = '';
        throw e;
      }
    },

    async removeBook(id) {
      await api.books.remove(id);
      if (this.currentBook?.id === id) {
        this.currentBook = null;
        this.currentChapter = 0;
      }
      await this.init();
    },

    async renameBook(id, title) {
      await api.books.update(id, { title });
      await this.init();
      if (this.currentBook?.id === id) await this.openBook(id);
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

    applySettings() {
      const s = this.settings;
      const root = document.documentElement;
      root.dataset.theme = s.theme;
      // 应用外壳明暗跟随阅读主题，但使用独立的 --app-* 令牌（阅读主题颜色保持原样）
      root.dataset.ui = (s.theme === 'yabei' || s.theme === 'dark') ? 'dark' : 'light';
      root.style.setProperty('--reader-font-size', `${s.fontSize}px`);
      root.style.setProperty('--reader-line-height', s.lineHeight);
      root.style.setProperty('--measure', `${s.measure}px`);
      root.style.setProperty('--pad-x', `${s.padX}px`);
      root.style.setProperty('--para-gap', `${s.paraGap}px`);
      root.style.setProperty('--indent', s.indent);
      root.style.setProperty('--align', s.align);
    },

    // 兼容旧调用
    applyTheme() { this.applySettings(); },
  },
});

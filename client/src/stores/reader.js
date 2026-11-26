import { defineStore } from 'pinia';
import { api } from '../api';

export const useReaderStore = defineStore('reader', {
  state: () => ({
    categories: [],
    books: [],
    currentBook: null,
    currentChapter: 0,
    scrollOffset: 0,
    currentPage: 0,
    pageTotal: 1,
    settings: { theme: 'eyeCare', fontSize: 18, lineHeight: 1.9, sidebarCollapsed: false, tocCollapsed: false },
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
    chapter() {
      return this.currentBook?.chapters?.[this.currentChapter] || null;
    },
    chapters() {
      return this.currentBook?.chapters || [];
    },
    // 全书阅读进度 0-100：已完成章节 + 本章当前页占比（每翻一页都有可见推进）
    overallProgress() {
      const total = this.chapters.length;
      if (!total) return 0;
      const pageRatio = (this.currentPage + 1) / this.pageTotal;
      return Math.round((this.currentChapter + pageRatio) / total * 100);
    },
    // 本章阅读进度 0-100：按「已读页数 / 本章总页数」计算，首页即为 1/N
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
        this.settings = { ...this.settings, ...settings };
        this.applyTheme();
        if (books.length) await this.openBook(books[0].id);
      } finally {
        this.loading = false;
      }
    },

    setCategory(id) {
      this._activeCategory = id;
      // 离开初始页且当前未打开书籍时，自动打开该分类第一本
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
    },

    async openBook(id) {
      const book = await api.books.get(id);
      this.currentBook = book;
      this.currentChapter = Math.min(book.progressChapter || 0, Math.max(book.chapters.length - 1, 0));
      this.currentPage = book.progressOffset || 0;
      await this.saveProgress();
    },

    async gotoChapter(index) {
      if (!this.currentBook) return;
      const total = this.currentBook.chapters.length;
      this.currentChapter = Math.max(0, Math.min(index, total - 1));
      this.currentPage = 0;
      await this.saveProgress();
    },

    nextChapter() { return this.gotoChapter(this.currentChapter + 1); },
    prevChapter() { return this.gotoChapter(this.currentChapter - 1); },

    // 章内翻页，只在本章范围内夹紧；换章由 gotoChapter 统一负责
    async gotoPage(index) {
      if (!this.currentBook) return;
      const target = Math.max(0, Math.min(index, this.pageTotal - 1));
      if (target === this.currentPage) return;
      this.currentPage = target;
      await this.saveProgress();
    },
    nextPage() { return this.gotoPage(this.currentPage + 1); },
    prevPage() { return this.gotoPage(this.currentPage - 1); },

    // 分页组件测得总页数后调用，夹紧当前页
    setPageTotal(total) {
      this.pageTotal = Math.max(1, total);
      if (this.currentPage > this.pageTotal - 1) {
        this.currentPage = this.pageTotal - 1;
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
      this.importHint = '正在解析文件、生成目录与正文缓存…';
      try {
        const result = await api.books.import(file, meta);
        this.importHint = '解析与缓存完成，正在刷新页面…';
        // 留出时间让用户看到完成提示，再整页刷新以重新加载解析结果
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
      this.applyTheme();
      await api.settings.save({ [key]: value });
    },

    applyTheme() {
      document.documentElement.dataset.theme = this.settings.theme;
      document.documentElement.style.setProperty('--reader-font-size', `${this.settings.fontSize}px`);
      document.documentElement.style.setProperty('--reader-line-height', this.settings.lineHeight);
    },
  },
});

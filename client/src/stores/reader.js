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
  }),

  getters: {
    activeCategoryId: (s) => s._activeCategory ?? 1,
    visibleBooks(state) {
      const id = state._activeCategory ?? 1;
      if (!id || id === 1) return state.books;
      return state.books.filter((b) => b.categoryId === id);
    },
    chapter() {
      return this.currentBook?.chapters?.[this.currentChapter] || null;
    },
    chapters() {
      return this.currentBook?.chapters || [];
    },
    // 全书阅读进度 0-100：已完成章节 + 本章内页比例
    overallProgress() {
      const total = this.chapters.length;
      if (!total) return 0;
      const pageRatio = this.pageTotal > 1 ? this.currentPage / (this.pageTotal - 1) : 1;
      return Math.round((this.currentChapter + pageRatio) / total * 100);
    },
    // 本章阅读进度 0-100
    chapterProgress() {
      return this.pageTotal > 1 ? Math.round(this.currentPage / (this.pageTotal - 1) * 100) : 100;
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

    // 章内翻页；末页自动进入下一章（不越界）
    async gotoPage(index) {
      if (!this.currentBook) return;
      if (index >= this.pageTotal) {
        if (this.currentChapter < this.chapters.length - 1) return this.nextChapter();
        return;
      }
      this.currentPage = Math.max(0, index);
      await this.saveProgress();
    },
    nextPage() { return this.gotoPage(this.currentPage + 1); },
    prevPage() {
      if (this.currentPage > 0) return this.gotoPage(this.currentPage - 1);
      if (this.currentChapter > 0) return this.prevChapter();
    },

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
      const result = await api.books.import(file, meta);
      await this.init();
      await this.openBook(result.id);
      return result;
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

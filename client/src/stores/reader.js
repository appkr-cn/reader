import { defineStore } from 'pinia';
import { api } from '../api';

export const useReaderStore = defineStore('reader', {
  state: () => ({
    categories: [],
    books: [],
    currentBook: null,
    currentChapter: 0,
    scrollOffset: 0,
    settings: { theme: 'eyeCare', fontSize: 18, lineHeight: 1.9, sidebarCollapsed: false },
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
      this.scrollOffset = book.progressOffset || 0;
      await this.saveProgress();
    },

    async gotoChapter(index) {
      if (!this.currentBook) return;
      const total = this.currentBook.chapters.length;
      this.currentChapter = Math.max(0, Math.min(index, total - 1));
      this.scrollOffset = 0;
      await this.saveProgress();
    },

    nextChapter() { return this.gotoChapter(this.currentChapter + 1); },
    prevChapter() { return this.gotoChapter(this.currentChapter - 1); },

    async saveProgress(offset = this.scrollOffset) {
      if (!this.currentBook) return;
      this.scrollOffset = offset;
      await api.books.progress(this.currentBook.id, this.currentChapter, offset);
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

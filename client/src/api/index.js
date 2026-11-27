async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

export const api = {
  categories: {
    list: () => request('/categories'),
    create: (name) => request('/categories', { method: 'POST', body: JSON.stringify({ name }) }),
    reorder: (ids) => request('/categories/reorder', { method: 'PUT', body: JSON.stringify({ ids }) }),
    rename: (id, name) => request(`/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
    remove: (id) => request(`/categories/${id}`, { method: 'DELETE' }),
  },
  books: {
    list: () => request('/books'),
    get: (id) => request(`/books/${id}`),
    // 按需加载单节正文（骨架只带章节元数据）
    section: (id, index) => request(`/books/${id}/sections/${index}`),
    import: async (file, meta = {}) => {
      const form = new FormData();
      form.append('file', file);
      Object.entries(meta).forEach(([k, v]) => v != null && form.append(k, v));
      const res = await fetch('/api/books/import', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '导入失败');
      return data;
    },
    progress: (id, chapter, offset) => request(`/books/${id}/progress`, {
      method: 'PUT', body: JSON.stringify({ chapter, offset }),
    }),
    update: (id, patch) => request(`/books/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
    // 重新识别书名 / 作者：默认跳过手动改过的书
    reidentify: (payload = {}) => request('/books/reidentify', { method: 'POST', body: JSON.stringify(payload) }),
    remove: (id) => request(`/books/${id}`, { method: 'DELETE' }),
    // 批量管理：action = 'delete' | 'move'
    batch: (payload) => request('/books/batch', { method: 'POST', body: JSON.stringify(payload) }),
  },
  settings: {
    get: () => request('/settings'),
    save: (patch) => request('/settings', { method: 'PUT', body: JSON.stringify(patch) }),
  },
};

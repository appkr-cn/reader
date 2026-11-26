import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// 统一入口：按书籍原文件地址加载 PDF 文档，供正文渲染与目录缩略图共用
export async function loadPdfDocument(bookId) {
  const res = await fetch(`/api/books/${bookId}/file`);
  if (!res.ok) throw new Error('原文件读取失败');
  const data = await res.arrayBuffer();
  return pdfjsLib.getDocument({ data }).promise;
}

export { pdfjsLib };

function buildSummary(chapters) {
  const parts = [];
  for (const c of chapters.slice(0, 30)) {
    const text = (c.text || '').replace(/\s+/g, ' ').trim();
    const sentences = text.split(/[。！？.!?]/).map(s => s.trim()).filter(s => s.length > 8);
    const picked = sentences.slice(0, 3).join('。');
    parts.push(`【${c.title}】${picked || text.slice(0, 120)}。`);
  }
  return parts.join('\n');
}

module.exports = { buildSummary };

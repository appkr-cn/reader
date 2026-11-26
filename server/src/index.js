const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/api/categories', require('./routes/categories'));
app.use('/api/books', require('./routes/books'));
app.use('/api/settings', require('./routes/settings'));

app.get('/api/status', (_req, res) => res.json({ ok: true }));

const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`reader server running on http://127.0.0.1:${PORT}`);
});

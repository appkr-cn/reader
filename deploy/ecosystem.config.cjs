// reader · PM2 进程守护（不用 Docker 的裸机方案）
// 启动：pm2 start deploy/ecosystem.config.cjs
// 开机自启：pm2 save && pm2 startup
// 注意：SQLite 是单写者，必须单实例 fork 模式，不要开 cluster / instances > 1。

const path = require('path');

module.exports = {
  apps: [
    {
      name: 'reader',
      cwd: path.join(__dirname, '..'),
      script: 'server/src/index.js',
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
      out_file: path.join(__dirname, '..', 'logs', 'reader.out.log'),
      error_file: path.join(__dirname, '..', 'logs', 'reader.err.log'),
      merge_logs: true,
      time: true,
    },
  ],
};

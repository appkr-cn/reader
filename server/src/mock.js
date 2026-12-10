/**
 * mock 数据源：`--mock` 时把库换成内存 SQLite，并塞一批示例书。
 * 用途：演示、截图、前端调样式时不必碰真实 reader.db，也不会写脏数据。
 *
 * 只写 books / chapters / categories / settings 四张表，字段形状与真实导入后一致：
 * toc 用 { label, chapterIndex }，正文同时写 text 与 body（blocks 留空按纯文本渲染）。
 */

const crypto = require('crypto');

const CATEGORIES = ['文学小说', '技术阅读', '哲学历史', '随笔笔记'];

const BOOKS = [
  {
    title: '山月记',
    author: '中岛敦',
    category: '文学小说',
    format: 'txt',
    summary: '一个人如何在自尊与自卑之间，把自己活成一头野兽。',
    recommendation: '短篇里最锋利的一刀，读完会安静很久。',
    chapters: [
      {
        t: '一 · 陇西的李征',
        p: [
          '陇西的李征博学多才，却始终不肯低头。他觉得自己该以诗名动天下，又怕被人指出不过中人之资。',
          '于是他不再与人往来，独自住在山中，日复一日地推敲字句。夜里风过松林，他常把风声听成旁人的嗤笑。',
        ],
      },
      {
        t: '二 · 虎',
        p: [
          '某天清晨，他发觉自己的声音变了，手掌生出了斑纹。他奔到溪边，水面上是一张陌生的兽脸。',
          '变成虎以后，他反而想通了许多事：从前的傲慢，不过是害怕被看轻罢了。',
        ],
      },
      {
        t: '三 · 旧友',
        p: [
          '老友路过山下，听见林中有人唤他的名字。两人隔着月色说了半宿的话，谁也没有走近。',
          '天亮时林中只剩风声。老友在原地站了很久，最后把带来的酒洒在了地上。',
        ],
      },
    ],
  },
  {
    title: '长夜将尽',
    author: '林见白',
    category: '文学小说',
    format: 'txt',
    summary: '一座北方小城的冬天，和三个不肯离开的人。',
    recommendation: '节奏很慢，但每一页都在下雪。',
    chapters: [
      {
        t: '第一章 停电',
        p: [
          '雪下到第三天，城东的线路断了。整条街只剩下糖厂门口那盏灯，忽明忽暗地撑着。',
          '老周把炉子捅旺，搬了张凳子坐在门口，像在等一个不会再来的客人。',
        ],
      },
      {
        t: '第二章 糖厂',
        p: [
          '糖厂停产是在九年前。机器还在，齿轮上落了一层灰，摸上去像细雪。',
          '小满小时候在这里捡过甜菜渣，她记得那时候空气是甜的，甜得让人发慌。',
        ],
      },
      {
        t: '第三章 天亮',
        p: [
          '电来的时候是凌晨四点，日光灯嗡地一声全亮了，晃得人睁不开眼。',
          '老周站起来，把凳子搬回屋里，顺手关了灯。天已经亮了，用不着灯了。',
        ],
      },
    ],
  },
  {
    title: '把服务端写小一点',
    author: '陈默',
    category: '技术阅读',
    format: 'md',
    summary: '一个进程、一个端口、一个数据库文件，够用就好。',
    recommendation: '写给把简单问题做复杂的人，包括我自己。',
    chapters: [
      {
        t: '一 · 先砍依赖',
        p: [
          '每引入一个依赖，你就多了一个必须理解的系统。真正需要它的那天，你会庆幸；其余时候，你只是在为它付利息。',
          '先问：标准库能不能做完？如果不能，再问：能不能用两百行自己写完？',
        ],
      },
      {
        t: '二 · 一个文件就是数据库',
        p: [
          'SQLite 不是玩具。单文件、事务、外键、备份接口齐全，几万本书的元数据它连热身都算不上。',
          '把它当一个文件看，备份就是拷贝，迁移就是搬走。这比任何云服务都可靠。',
        ],
      },
      {
        t: '三 · 前端也要小',
        p: [
          '不要为了一个下拉框引入整套组件库。样式写在令牌里，组件按页拆，打包体积会自己变小。',
          '衡量标准只有一条：冷启动到能读书，要几秒。',
        ],
      },
    ],
  },
  {
    title: '索引的代价',
    author: '周聿',
    category: '技术阅读',
    format: 'md',
    summary: '为什么加了索引反而更慢，以及什么时候该删掉它。',
    recommendation: '把 EXPLAIN 看成体检报告，而不是判决书。',
    chapters: [
      {
        t: '一 · 写放大',
        p: [
          '每个索引都是一份额外的副本，插入时要同步更新。表上五个索引，写入成本可能翻几倍。',
          '读多写少的表可以多建，写入密集的表要克制。',
        ],
      },
      {
        t: '二 · 选择率',
        p: [
          '一个只区分男女的字段建索引，查出来还是一半数据，优化器会直接放弃它。',
          '索引适合高选择率的列，或者多列组合后能唯一定位的场景。',
        ],
      },
      {
        t: '三 · 什么时候删',
        p: [
          '打开慢查询日志，看三个月内没有被命中过的索引，它们只是负担。',
          '删之前先确认没有语句依赖它，然后观察一周的响应时间。',
        ],
      },
    ],
  },
  {
    title: '沉思录',
    author: '马可·奥勒留',
    category: '哲学历史',
    format: 'txt',
    summary: '一个罗马皇帝写给自己的备忘，关于克制、责任与无常。',
    recommendation: '不必一次读完，随手翻一页都够用一天。',
    chapters: [
      {
        t: '卷一',
        p: [
          '从祖父那里，我学会了温和；从父亲那里，我学会了谦逊；从母亲那里，我学会了敬畏神明而不迷信。',
          '我感谢命运让我早早明白：所谓修养，是把该做的事做完，而不是把话说漂亮。',
        ],
      },
      {
        t: '卷二',
        p: [
          '每天清晨告诉自己：今天会遇到多管闲事的人、忘恩负义的人、傲慢的人。他们如此，是因为分不清善恶。',
          '我既然明白这一点，就不该恼怒，也不该指望他们改变。',
        ],
      },
      {
        t: '卷三',
        p: [
          '时间是一条河，一切发生的事情都流走了。名声、非议、恐惧，都一样。',
          '那么剩下能做的，只有把眼前这件事做得像样一点。',
        ],
      },
    ],
  },
  {
    title: '一个朝代的账本',
    author: '许砚',
    category: '哲学历史',
    format: 'txt',
    summary: '从税册、粮价与驿站记录里，看一个王朝如何慢慢漏气。',
    recommendation: '历史不只是帝王将相，还有米价和运脚。',
    chapters: [
      {
        t: '第一章 税册',
        p: [
          '县衙的税册每年重抄一遍，抄的人未必识字，字迹一年比一年潦草。',
          '到后来，同一块田在册子上有三个主人，谁也不肯认领那笔欠税。',
        ],
      },
      {
        t: '第二章 粮价',
        p: [
          '丰年谷贱，农人卖粮换不回种子钱；荒年谷贵，城里人买不起一斗米。',
          '中间那层人，靠的就是把丰年的粮囤到荒年。',
        ],
      },
      {
        t: '第三章 驿路',
        p: [
          '驿站的马匹数量是有定制的，实际能跑的一半都不到。公文在路上走二十天，抵达时事情早已变了。',
          '一个庞大机构的老去，往往不是轰然倒塌，而是每个环节都慢了一点点。',
        ],
      },
    ],
  },
  {
    title: '读书与走路',
    author: '苏迟',
    category: '随笔笔记',
    format: 'txt',
    summary: '四十几篇短文，写书、写路、写坐在窗前发呆的下午。',
    recommendation: '适合放在床头，一次读两页。',
    chapters: [
      {
        t: '书桌靠窗',
        p: [
          '书桌靠窗有个坏处：读两页就忍不住抬头。好处是，抬头的那些时刻，往往比书里写得更值得记。',
          '我把这些时刻写在本子背面，写完就忘了，偶尔翻到，像捡到别人的字。',
        ],
      },
      {
        t: '走路的时候不听课',
        p: [
          '戴耳机走路，路就只剩一条线。摘下来，才有菜市场、修车摊、有人在楼上敲钉子。',
          '世界不缺信息，缺的是没被安排的十分钟。',
        ],
      },
      {
        t: '慢一点的书',
        p: [
          '有些书适合一口气读完，有些书必须慢慢读，读快了就什么都没留下。',
          '分辨的方法很简单：读完以后，你还想不想回到其中某一页。',
        ],
      },
    ],
  },
  {
    title: '安静的力量',
    author: '沈知白',
    category: '随笔笔记',
    format: 'txt',
    summary: '关于不擅长社交的人，如何在嘈杂里保住自己的节奏。',
    recommendation: '不是教你变外向，是教你不用变。',
    chapters: [
      {
        t: '一 · 不必合群',
        p: [
          '饭桌上最安静的那个人，往往把每句话都听进去了。他不需要用说话来证明自己在场。',
          '合群是一种能力，独处也是。两者都不该被当成缺陷。',
        ],
      },
      {
        t: '二 · 留白',
        p: [
          '日程表排满的人，看起来高效，其实没有一刻在想事情。',
          '每天留一个不安排任何事的时段，哪怕只有二十分钟。',
        ],
      },
      {
        t: '三 · 慢回复',
        p: [
          '不是每条消息都要立刻回。真正要紧的事，对方会再打一次电话。',
          '把注意力当成有限的资源来分配，日子会松很多。',
        ],
      },
    ],
  },
  {
    title: '旧书店的账',
    author: '顾行',
    category: '文学小说',
    format: 'txt',
    summary: '一间开了三十年的旧书店，和一本始终卖不出去的书。',
    recommendation: '读完想去逛一次旧书店。',
    chapters: [
      {
        t: '第一章 那本书',
        p: [
          '书架最里面那本，书脊已经开裂，标价一直没改。老板说，这本书不卖。',
          '不卖的书，往往有一个不肯说的来由。',
        ],
      },
      {
        t: '第二章 常客',
        p: [
          '每周三下午，那个穿灰外套的人都会来，站同一个位置，翻同一本。',
          '老板从不去打扰他，只是每次都把凳子往那边挪半寸。',
        ],
      },
      {
        t: '第三章 关门',
        p: [
          '书店关门那天，灰外套来了，把那本书买走了，价格是原来的十倍。',
          '老板收下钱，又从抽屉里拿出一张纸，说：这是它原来的主人留下的。',
        ],
      },
    ],
  },
  {
    title: '写给自己看的文档',
    author: '何夕',
    category: '技术阅读',
    format: 'md',
    summary: '半年后的你会感谢现在的你，前提是文档写对了地方。',
    recommendation: '比任何规范都实用的一条：写为什么，不写是什么。',
    chapters: [
      {
        t: '一 · 为什么',
        p: [
          '代码能说明做了什么，说不清为什么这么做。三个月后你只会记得结果，不记得取舍。',
          '把被否决的方案和理由写下来，价值比流程图高十倍。',
        ],
      },
      {
        t: '二 · 放在哪',
        p: [
          '注释写在离代码最近的地方，决策写在仓库里，长期知识写在能搜到的地方。',
          '写在聊天记录里的知识，等于没写。',
        ],
      },
      {
        t: '三 · 什么时候删',
        p: [
          '过期的文档比没有文档更糟，它会让下一个人相信错误的东西。',
          '每次改代码，顺手删掉对不上的那一段。',
        ],
      },
    ],
  },
  {
    title: '河与桥',
    author: '周牧',
    category: '哲学历史',
    format: 'txt',
    summary: '一条河改道七次，桥修了六座，城的位置跟着挪了三次。',
    recommendation: '地理决定论的一本小册子。',
    chapters: [
      {
        t: '第一章 第一次改道',
        p: [
          '河改道那年，渡口的人一夜之间没了生意，对岸的集市却热闹起来。',
          '没有人搬走，他们只是把船换成了筏子，把摊位挪到了新的岸边。',
        ],
      },
      {
        t: '第二章 石桥',
        p: [
          '第一座石桥修了十一年，建成三年后被洪水冲垮。第二座用了更深的桥基，站了两百年。',
          '失败教会人的，往往只是把桩打深一点。',
        ],
      },
      {
        t: '第三章 城',
        p: [
          '城跟着水走。旧城的墙基现在埋在田里，犁地时还能翻出瓦片。',
          '所谓故乡，也许只是某一代人恰好停下来的地方。',
        ],
      },
    ],
  },
  {
    title: '一页便签',
    author: '',
    category: '随笔笔记',
    format: 'txt',
    summary: '最短的一本，只有三句话。',
    recommendation: '用来测试单章、无作者的书。',
    chapters: [
      {
        t: '便签',
        p: [
          '这一页只有三句话。第一句用来确认正文能正常渲染。',
          '第二句用来确认段落间距、行高与首行缩进。第三句用来确认翻到末尾时进度条能走满。',
        ],
      },
    ],
  },
];

function seed(db) {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM books').get().n;
  if (existing) return { categories: 0, books: 0 };

  const findCategory = db.prepare('SELECT id FROM categories WHERE name = ?');
  const insertCategory = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
  const insertBook = db.prepare(`
    INSERT INTO books (id, title, author, category_id, format, file_name, source_type, rendition,
      meta, page_count, summary, recommendation, content_hash, file_size, toc, skeleton,
      progress_chapter, progress_offset, created_at)
    VALUES (@id, @title, @author, @categoryId, @format, @fileName, 'text', 'reflowable',
      @meta, @pageCount, @summary, @recommendation, @hash, @fileSize, @toc, '{}',
      @progressChapter, @progressOffset, @createdAt)
  `);
  const insertChapter = db.prepare(`
    INSERT INTO chapters (book_id, chapter_index, title, text, body, blocks, notes)
    VALUES (?, ?, ?, ?, ?, '', '[]')
  `);
  const insertSetting = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  const base = Date.now() - BOOKS.length * 3600_000;
  const idOf = new Map();

  db.transaction(() => {
    // db.js 已经种过默认分类（全部书籍 / 文学小说 / 技术阅读 / 哲学历史），
    // 这里只补缺的那一个，复用已有 id，否则会多出一套重名分类
    let nextSort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM categories').get().n;
    CATEGORIES.forEach((name) => {
      const hit = findCategory.get(name);
      idOf.set(name, hit ? hit.id : insertCategory.run(name, nextSort++).lastInsertRowid);
    });

    BOOKS.forEach((book, i) => {
      const id = crypto.randomUUID();
      // 先写 books 再写 chapters：chapters.book_id 有外键，顺序反了会报 FOREIGN KEY
      insertBook.run({
        id,
        title: book.title,
        author: book.author || '',
        categoryId: idOf.get(book.category) || null,
        format: book.format,
        fileName: `${book.title}.${book.format}`,
        meta: JSON.stringify({ mock: true }),
        pageCount: book.chapters.length,
        summary: book.summary || '',
        recommendation: book.recommendation || '',
        // 空哈希：不与真实书库判重，也不会在「找出重复」里成组
        hash: '',
        fileSize: book.chapters.reduce((n, c) => n + c.p.join('\n\n').length, 0) * 3,
        toc: JSON.stringify(book.chapters.map((c, ci) => ({ label: c.t, chapterIndex: ci }))),
        progressChapter: i === 2 ? 1 : 0,
        progressOffset: 0,
        createdAt: new Date(base + i * 3600_000).toISOString(),
      });
      book.chapters.forEach((c, ci) => {
        const text = c.p.join('\n\n');
        insertChapter.run(id, ci, c.t, text, text);
      });
    });

    // 站点名带 mock 标记，一眼能认出这是假数据
    insertSetting.run('siteName', JSON.stringify('书斋 · 示例数据'));
  })();

  return { categories: CATEGORIES.length, books: BOOKS.length };
}

module.exports = { seed };

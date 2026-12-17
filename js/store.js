/* =========================================================
 * store.js —— 数据层
 * 实体：users / items / claims / orders / reports
 * 所有状态流转都写入 timeline（操作人 + 时间 + 说明）
 * 持久化：localStorage
 * ========================================================= */
(function () {
  'use strict';

  var DB_KEY = 'campusflow.db.v1';
  var SESSION_KEY = 'campusflow.session';

  var CATEGORIES = ['证件卡类', '电子产品', '书籍资料', '钥匙门禁', '衣物配饰', '运动器材', '生活用品', '其他'];
  var CAMPUSES = ['主校区', '东校区', '西校区', '南校区'];
  var REPORT_REASONS = ['虚假信息', '违禁物品', '价格欺诈', '辱骂骚扰', '疑似诈骗', '其他'];

  /* ---------- 状态机定义 ---------- */
  // 失物招领：pending → online → claiming → done / offline
  // 二手交易：pending → online → locked → sold / offline
  var ITEM_STATUS = {
    pending: '待审核',
    online: '公示中',
    claiming: '认领核实中',
    done: '已办结',
    locked: '交易中',
    sold: '已售出',
    offline: '已下架'
  };

  var CLAIM_STATUS = { pending: '待处理', approved: '已通过', rejected: '已驳回' };
  var ORDER_STATUS = { pending: '待卖家确认', trading: '交易中', done: '已完成', cancelled: '已取消' };
  var REPORT_STATUS = { pending: '待处理', resolved: '已成立', rejected: '不成立' };

  var TYPE_LABEL = { lost: '寻物', found: '招领', sale: '出售' };

  var db = null;

  /* ---------- 工具 ---------- */
  function nowISO() { return new Date().toISOString(); }
  function hoursAgo(h) { return new Date(Date.now() - h * 3600 * 1000).toISOString(); }

  function daysAgo(d, hh, mm) {
    var t = new Date();
    t.setDate(t.getDate() - d);
    t.setHours(typeof hh === 'number' ? hh : 10, mm || 0, 0, 0);
    return t.toISOString();
  }

  function plusHours(iso, h) { return new Date(new Date(iso).getTime() + h * 3600 * 1000).toISOString(); }

  function ok(data) { return { ok: true, data: data }; }
  function fail(msg) { return { ok: false, msg: msg }; }

  function uid(prefix) {
    db.meta.seq += 1;
    return prefix + db.meta.seq;
  }

  function save() {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { /* 忽略配额错误 */ }
  }

  function entry(action, by, note, at) {
    return {
      at: at || nowISO(),
      action: action,
      by: by && by.name ? by.name : '系统',
      note: note || ''
    };
  }

  function pushTl(entity, action, by, note) {
    if (!entity.timeline) entity.timeline = [];
    entity.timeline.push(entry(action, by, note));
  }

  // 信息下架时关闭其所有待处理认领申请，避免申请悬置或被"复活"
  function closePendingClaims(itemId, reason) {
    db.claims.forEach(function (x) {
      if (x.itemId === itemId && x.status === 'pending') {
        x.status = 'rejected';
        x.handledBy = '系统';
        x.timeline.push(entry('系统自动驳回', { name: '系统' }, reason || '信息已下架，认领申请关闭'));
      }
    });
  }

  /* ---------- 种子数据 ---------- */
  function seedDb() {
    var u1 = { id: 'U1', studentId: '2022110101', name: '张知远', campus: '主校区', role: 'student', status: 'active', password: '123456', joinedAt: daysAgo(210), avatar: '#0f6b5e' };
    var u2 = { id: 'U2', studentId: '2022110233', name: '林小满', campus: '东校区', role: 'student', status: 'active', password: '123456', joinedAt: daysAgo(180), avatar: '#a9660a' };
    var u3 = { id: 'U3', studentId: '2021120088', name: '陈屿', campus: '西校区', role: 'student', status: 'active', password: '123456', joinedAt: daysAgo(320), avatar: '#2a5da8' };
    var u4 = { id: 'U4', studentId: 'admin', name: '平台管理员', campus: '主校区', role: 'admin', status: 'active', password: '123456', joinedAt: daysAgo(400), avatar: '#4a3f8f' };
    var u5 = { id: 'U5', studentId: '2023120077', name: '郭文涛', campus: '南校区', role: 'student', status: 'banned', password: '123456', joinedAt: daysAgo(96), avatar: '#b02a24' };

    function mkItem(id, type, title, desc, category, campus, location, createdAt, author, status, price, views) {
      var it = {
        id: id, type: type, title: title, desc: desc,
        category: category, campus: campus, location: location,
        price: type === 'sale' ? price : null,
        contact: author.studentId,
        authorId: author.id, authorName: author.name,
        createdAt: createdAt,
        status: status,
        views: views || 30,
        timeline: []
      };
      it.timeline.push(entry('提交发布', author, '信息已提交，等待平台审核', createdAt));
      if (status !== 'pending') {
        it.timeline.push(entry('审核通过', { name: '平台管理员' }, '内容合规，进入公示', plusHours(createdAt, 2)));
      }
      return it;
    }

    var items = [
      mkItem('IT1001', 'lost', '丢失一把黑色长柄雨伞', '伞面纯黑，伞柄是弯曲的木质手柄，手柄内侧用记号笔写了"知远"两个字。周一下午在图书馆四楼自习区离开时忘在座位旁，回来找已经不见了。', '生活用品', '主校区', '图书馆四楼自习区', daysAgo(14, 15, 20), u1, 'done', null, 186),
      mkItem('IT1002', 'found', '捡到蓝色保温水杯（500ml）', '在第三教学楼 305 靠窗第二排捡到，蓝色磨砂杯身，杯底贴了一张卡通贴纸，里面还有半杯水。已暂存在教学楼一层值班室。', '生活用品', '东校区', '第三教学楼 305', daysAgo(6, 9, 40), u2, 'online', null, 91),
      mkItem('IT1003', 'lost', '校园卡丢失（姓名：陈屿）', '卡面姓名是陈屿，学院是计算机学院。最后一次刷卡是一食堂二楼，之后在篮球场附近找不到。卡套是深蓝色，里面还有一张公交卡。', '证件卡类', '西校区', '一食堂二楼', daysAgo(2, 18, 10), u3, 'claiming', null, 143),
      mkItem('IT1004', 'found', '捡到 AirPods 充电盒（无耳机）', '体育馆器材室门口台阶上捡到，白色充电盒，背面有轻微划痕，盒盖内侧贴了一小片红色胶带。请描述耳机名称后认领。', '电子产品', '主校区', '体育馆器材室', daysAgo(1, 20, 15), u2, 'pending', null, 12),
      mkItem('IT1005', 'lost', '丢了一串宿舍钥匙（三把）', '钥匙圈是银色金属环，上面挂着三把钥匙和一个小熊挂件，可能是傍晚从食堂回宿舍的路上掉的。', '钥匙门禁', '主校区', '6 号宿舍楼下', daysAgo(3, 19, 5), u1, 'online', null, 77),
      mkItem('IT1006', 'found', '图书馆还书处捡到《高等数学》上册', '同济第七版，扉页写着名字缩写"L.X.M"，中间有大量笔记和便利贴，看起来是复习用的。已交到图书馆二楼服务台。', '书籍资料', '西校区', '图书馆二楼还书处', daysAgo(8, 16, 30), u3, 'online', null, 64),
      mkItem('IT1007', 'lost', '黑色笔记本（贴了很多贴纸）', 'A5 大小，黑色硬壳，封面贴了几张乐队和动漫贴纸，里面是专业课笔记。可能在实验楼 B204 上机时落下。', '书籍资料', '东校区', '实验楼 B204', daysAgo(5, 11, 25), u2, 'online', 25, 58),
      mkItem('IT1008', 'sale', '捷安特山地车 26 寸', '骑了两年，暑假刚换过刹车皮和链条，车架有几处掉漆。带原装车锁和打气筒，毕业离校急出，可小刀。', '运动器材', '主校区', '主校区南门', daysAgo(9, 13, 0), u1, 'online', 320, 412),
      mkItem('IT1009', 'sale', '小米台灯 Pro（护眼版）', '买来宿舍用了三个月，无划痕，三档色温可调，支持无线充电底座。因换了宿舍用不上，配件和包装都在。', '生活用品', '主校区', '主校区 6 号宿舍楼', daysAgo(4, 10, 30), u1, 'locked', 45, 203),
      mkItem('IT1010', 'sale', '24 寸显示器（1080P 60Hz）', '自用一年半，无坏点无划痕，带 HDMI 线和支架，适合宿舍接笔记本。毕业出，只支持校内自提。', '电子产品', '主校区', '主校区西门', daysAgo(11, 15, 45), u1, 'sold', 420, 528),
      mkItem('IT1011', 'sale', '考研英语真题套装（2015-2024）', '全套十本，只做过两三套的翻译部分，其余基本全新，笔记用铅笔可擦除。可单卖某几年。', '书籍资料', '东校区', '东校区图书馆东门', daysAgo(3, 14, 20), u2, 'online', 25, 167),
      mkItem('IT1012', 'sale', '机械键盘 87 键（青轴）', '购入价 399，用了一年，键帽有轻微油光，功能一切正常。可换键帽。', '电子产品', '西校区', '西校区宿舍 3 栋', daysAgo(7, 21, 10), u3, 'offline', 180, 244),
      mkItem('IT1013', 'sale', '电热毯（单人 1.5m）', '全新未拆封，双十一多买了一床。宿舍可用。', '生活用品', '西校区', '西校区宿舍 3 栋', daysAgo(1, 9, 0), u3, 'pending', 60, 9),
      mkItem('IT1014', 'sale', '罗技 G102 游戏鼠标', '用了一学期，左键有轻微使用痕迹，灯光正常，附 USB 线。因为换了无线鼠标所以出。', '电子产品', '东校区', '东校区宿舍 5 栋', daysAgo(2, 16, 40), u2, 'online', 90, 121)
    ];

    /* 针对个别条目的额外流转留痕 */
    var map = {};
    items.forEach(function (i) { map[i.id] = i; });

    map.IT1001.timeline.push(entry('收到认领申请', u2, '申请人：林小满', daysAgo(13, 9, 0)));
    map.IT1001.timeline.push(entry('认领通过', u1, '物品已归还申请人', daysAgo(12, 18, 30)));

    map.IT1003.timeline.push(entry('收到认领申请', u1, '申请人：张知远', daysAgo(1, 10, 20)));

    map.IT1009.timeline.push(entry('买家下单锁定', u3, '买家：陈屿，待卖家确认', daysAgo(1, 11, 0)));
    map.IT1010.timeline.push(entry('买家下单锁定', u2, '买家：林小满', daysAgo(10, 9, 15)));
    map.IT1010.timeline.push(entry('卖家确认，交易中', u1, '约定西门自提', daysAgo(10, 12, 0)));
    map.IT1010.timeline.push(entry('交易完成', u2, '成交价 ¥420', daysAgo(9, 17, 40)));

    map.IT1012.timeline.push(entry('管理员下架', { name: '平台管理员' }, '举报成立：疑似违禁电子产品', daysAgo(6, 10, 0)));

    var claims = [
      {
        id: 'CL1001', itemId: 'IT1001', itemTitle: '丢失一把黑色长柄雨伞',
        applicantId: 'U2', applicantName: '林小满', contact: '2022110233',
        desc: '伞柄内侧确实有手写的"知远"，木质手柄有一道小裂纹，我上周在图书馆四楼看到过。',
        status: 'approved', createdAt: daysAgo(13, 9, 0), handledBy: '张知远',
        timeline: [
          entry('提交认领申请', u2, '等待发布者核实', daysAgo(13, 9, 0)),
          entry('认领通过', u1, '物品已归还申请人', daysAgo(12, 18, 30))
        ]
      },
      {
        id: 'CL1002', itemId: 'IT1001', itemTitle: '丢失一把黑色长柄雨伞',
        applicantId: 'U5', applicantName: '郭文涛', contact: '2023120077',
        desc: '我丢了一把黑色雨伞，应该是我的。',
        status: 'rejected', createdAt: daysAgo(13, 20, 0), handledBy: '张知远',
        timeline: [
          entry('提交认领申请', u5, '等待发布者核实', daysAgo(13, 20, 0)),
          entry('认领驳回', u1, '无法描述物品特征，疑似误领', daysAgo(12, 18, 20))
        ]
      },
      {
        id: 'CL1003', itemId: 'IT1003', itemTitle: '校园卡丢失（姓名：陈屿）',
        applicantId: 'U1', applicantName: '张知远', contact: '2022110101',
        desc: '在篮球场捡到一张校园卡，姓名是陈屿，卡套深蓝色，里面夹了一张公交卡。',
        status: 'pending', createdAt: daysAgo(1, 10, 20), handledBy: '',
        timeline: [entry('提交认领申请', u1, '等待发布者核实', daysAgo(1, 10, 20))]
      },
      {
        id: 'CL1004', itemId: 'IT1006', itemTitle: '图书馆还书处捡到《高等数学》上册',
        applicantId: 'U1', applicantName: '张知远', contact: '2022110101',
        desc: '扉页名字缩写 L.X.M，我有配套的习题册，可以对照笔记笔迹。',
        status: 'pending', createdAt: hoursAgo(30), handledBy: '',
        timeline: [entry('提交认领申请', u1, '等待发布者核实', hoursAgo(30))]
      }
    ];

    var orders = [
      {
        id: 'OD1001', itemId: 'IT1010', itemTitle: '24 寸显示器（1080P 60Hz）',
        buyerId: 'U2', buyerName: '林小满', sellerId: 'U1', sellerName: '张知远',
        price: 420, place: '主校区西门', note: '周三下午方便，带笔记本现场测试',
        status: 'done', createdAt: daysAgo(10, 9, 10), finishedAt: daysAgo(9, 17, 40),
        timeline: [
          entry('买家下单', u2, '等待卖家确认', daysAgo(10, 9, 10)),
          entry('卖家确认，交易中', u1, '约定西门自提', daysAgo(10, 12, 0)),
          entry('买家确认完成', u2, '当面验机无误', daysAgo(9, 17, 40))
        ]
      },
      {
        id: 'OD1002', itemId: 'IT1009', itemTitle: '小米台灯 Pro（护眼版）',
        buyerId: 'U3', buyerName: '陈屿', sellerId: 'U1', sellerName: '张知远',
        price: 45, place: '主校区 6 号宿舍楼下', note: '今晚八点可以取',
        status: 'trading', createdAt: daysAgo(1, 11, 0), finishedAt: null,
        timeline: [
          entry('买家下单', u3, '等待卖家确认', daysAgo(1, 11, 0)),
          entry('卖家确认，交易中', u1, '约定今晚宿舍楼下交易', daysAgo(1, 11, 40))
        ]
      },
      {
        id: 'OD1003', itemId: 'IT1008', itemTitle: '捷安特山地车 26 寸',
        buyerId: 'U2', buyerName: '林小满', sellerId: 'U1', sellerName: '张知远',
        price: 320, place: '主校区南门', note: '想先看车',
        status: 'cancelled', createdAt: daysAgo(8, 10, 0), finishedAt: null,
        timeline: [
          entry('买家下单', u2, '等待卖家确认', daysAgo(8, 10, 0)),
          entry('订单取消', u2, '看车后觉得尺寸偏大，协商取消', daysAgo(7, 16, 0))
        ]
      }
    ];

    var reports = [
      {
        id: 'RP1001', targetType: 'item', targetId: 'IT1012', targetName: '机械键盘 87 键（青轴）',
        reason: '虚假信息', detail: '描述说是青轴，实际是红轴，而且不肯当面验货，怀疑货不对板。',
        reporterId: 'U2', reporterName: '林小满',
        status: 'resolved', createdAt: daysAgo(6, 9, 20), handledBy: '平台管理员', handledAt: daysAgo(6, 10, 0),
        timeline: [
          entry('提交举报', u2, '虚假信息', daysAgo(6, 9, 20)),
          entry('举报成立，内容下架', { name: '平台管理员' }, '核实描述与实物不符，已下架并要求整改', daysAgo(6, 10, 0))
        ]
      },
      {
        id: 'RP1002', targetType: 'item', targetId: 'IT1013', targetName: '电热毯（单人 1.5m）',
        reason: '违禁物品', detail: '电热毯属于大功率电器，宿舍严禁使用，容易引发火灾。',
        reporterId: 'U1', reporterName: '张知远',
        status: 'pending', createdAt: hoursAgo(20), handledBy: '', handledAt: null,
        timeline: [entry('提交举报', u1, '违禁物品', hoursAgo(20))]
      },
      {
        id: 'RP1003', targetType: 'user', targetId: 'U5', targetName: '郭文涛',
        reason: '辱骂骚扰', detail: '认领被拒后私信辱骂，并多次骚扰，请求处理该账号。',
        reporterId: 'U1', reporterName: '张知远',
        status: 'resolved', createdAt: daysAgo(12, 19, 30), handledBy: '平台管理员', handledAt: daysAgo(12, 20, 0),
        timeline: [
          entry('提交举报', u1, '辱骂骚扰', daysAgo(12, 19, 30)),
          entry('举报成立，用户封禁', { name: '平台管理员' }, '核实聊天记录后封禁账号', daysAgo(12, 20, 0))
        ]
      }
    ];

    return {
      meta: { seq: 1020, version: 1 },
      users: [u1, u2, u3, u4, u5],
      items: items,
      claims: claims,
      orders: orders,
      reports: reports
    };
  }

  function init() {
    var raw = null;
    try { raw = localStorage.getItem(DB_KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.items && parsed.users) { db = parsed; return; }
      } catch (e) { /* 数据损坏则重置 */ }
    }
    db = seedDb();
    save();
  }

  /* ---------- 会话 ---------- */
  function session() {
    var id = null;
    try { id = localStorage.getItem(SESSION_KEY); } catch (e) { id = null; }
    if (!id) return null;
    var u = db.users.filter(function (x) { return x.id === id; })[0];
    return u || null;
  }

  function login(studentId, password) {
    var sid = String(studentId || '').trim();
    var u = db.users.filter(function (x) { return x.studentId === sid; })[0];
    if (!u) return fail('学号 / 账号不存在');
    if (u.password !== password) return fail('密码错误');
    if (u.status === 'banned') return fail('该账号已被封禁，如有疑问请联系平台管理员');
    try { localStorage.setItem(SESSION_KEY, u.id); } catch (e) { /* ignore */ }
    return ok(u);
  }

  function logout() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    return ok();
  }

  function demoAccounts() {
    return db.users
      .filter(function (u) { return ['U1', 'U2', 'U4'].indexOf(u.id) >= 0; })
      .map(function (u) {
        return {
          studentId: u.studentId,
          name: u.name,
          role: u.role,
          label: u.role === 'admin' ? '平台管理员（可进后台）' : '学生账号（' + u.campus + '）',
          password: u.password
        };
      });
  }

  /* ---------- 查询 ---------- */
  function getItem(id) {
    return db.items.filter(function (i) { return i.id === id; })[0] || null;
  }

  function statusLabel(item) {
    if (item.status === 'online') {
      return item.type === 'sale' ? '在售' : (item.type === 'lost' ? '寻找中' : '招领中');
    }
    return ITEM_STATUS[item.status] || item.status;
  }

  function searchItems(f) {
    f = f || {};
    var list = db.items.slice();

    if (f.type && f.type !== 'all') {
      list = list.filter(function (i) {
        return f.type === 'lostfound' ? i.type !== 'sale' : i.type === f.type;
      });
    }
    if (!f.includeHidden) {
      list = list.filter(function (i) { return i.status !== 'pending' && i.status !== 'offline'; });
    }
    if (f.authorId) {
      list = list.filter(function (i) { return i.authorId === f.authorId; });
    }
    if (f.q) {
      var q = String(f.q).toLowerCase();
      list = list.filter(function (i) {
        return (i.title + ' ' + i.desc + ' ' + i.location + ' ' + i.authorName).toLowerCase().indexOf(q) >= 0;
      });
    }
    if (f.category) list = list.filter(function (i) { return i.category === f.category; });
    if (f.campus) list = list.filter(function (i) { return i.campus === f.campus; });
    if (f.days > 0) {
      var from = Date.now() - f.days * 86400000;
      list = list.filter(function (i) { return new Date(i.createdAt).getTime() >= from; });
    }
    if (f.priceMin !== '' && typeof f.priceMin !== 'undefined' && f.priceMin !== null) {
      list = list.filter(function (i) { return i.type === 'sale' && Number(i.price) >= Number(f.priceMin); });
    }
    if (f.priceMax !== '' && typeof f.priceMax !== 'undefined' && f.priceMax !== null) {
      list = list.filter(function (i) { return i.type === 'sale' && Number(i.price) <= Number(f.priceMax); });
    }

    var sort = f.sort || 'new';
    list.sort(function (a, b) {
      if (sort === 'priceAsc' || sort === 'priceDesc') {
        var pa = a.price == null ? Infinity : Number(a.price);
        var pb = b.price == null ? Infinity : Number(b.price);
        return sort === 'priceAsc' ? pa - pb : pb - pa;
      }
      if (sort === 'hot') return b.views - a.views;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    return list;
  }

  function claimsForItem(itemId) {
    return db.claims.filter(function (c) { return c.itemId === itemId; });
  }

  function myClaims(userId) {
    return db.claims.filter(function (c) { return c.applicantId === userId; });
  }

  /* ---------- 发布 / 审核 ---------- */
  function publish(p) {
    var u = session();
    if (!u) return fail('请先登录后再发布');
    if (u.status === 'banned') return fail('账号已被封禁，无法发布信息');

    var title = String(p.title || '').trim();
    var desc = String(p.desc || '').trim();

    if (['lost', 'found', 'sale'].indexOf(p.type) < 0) return fail('请选择发布类型');
    if (title.length < 4) return fail('标题至少需要 4 个字');
    if (title.length > 40) return fail('标题不能超过 40 个字');
    if (desc.length < 10) return fail('详细描述至少需要 10 个字');
    if (desc.length > 500) return fail('详细描述不能超过 500 个字');
    if (CATEGORIES.indexOf(p.category) < 0) return fail('请选择物品分类');
    if (CAMPUSES.indexOf(p.campus) < 0) return fail('请选择所在校区');
    if (String(p.location || '').trim().length > 30) return fail('具体位置不能超过 30 个字');
    if (String(p.contact || '').trim().length > 30) return fail('联系方式不能超过 30 个字');

    var price = null;
    if (p.type === 'sale') {
      var rawPrice = String(p.price == null ? '' : p.price).trim();
      if (!/^\d+(\.\d{1,2})?$/.test(rawPrice)) return fail('价格需为数字，最多保留两位小数');
      price = Number(rawPrice);
      if (!price || price <= 0) return fail('请填写有效的出售价格');
      if (price > 5000) return fail('校园二手单件价格不得超过 5000 元');
    }

    var item = {
      id: uid('IT'),
      type: p.type,
      title: title,
      desc: desc,
      category: p.category,
      campus: p.campus,
      location: String(p.location || '').trim() || '未填写',
      price: price,
      contact: String(p.contact || u.studentId).trim(),
      authorId: u.id,
      authorName: u.name,
      createdAt: nowISO(),
      status: 'pending',
      views: 0,
      timeline: [entry('提交发布', u, '信息已提交，等待平台审核')]
    };

    db.items.unshift(item);
    save();
    return ok(item);
  }

  function reviewItem(itemId, approve, note) {
    var u = session();
    var it = getItem(itemId);
    if (!u || u.role !== 'admin') return fail('仅平台管理员可审核');
    if (!it) return fail('信息不存在');
    if (it.status !== 'pending') return fail('该信息已处理过');

    if (approve) {
      it.status = 'online';
      pushTl(it, '审核通过', u, note || '内容合规，进入公示');
    } else {
      it.status = 'offline';
      pushTl(it, '审核驳回', u, note || '内容不符合平台规范，已下架');
    }
    save();
    return ok(it);
  }

  function takeDown(itemId, note) {
    var u = session();
    var it = getItem(itemId);
    if (!u) return fail('请先登录');
    if (!it) return fail('信息不存在');
    if (u.role !== 'admin' && it.authorId !== u.id) return fail('无权下架该信息');
    if (['offline', 'sold', 'done'].indexOf(it.status) >= 0) return fail('当前状态不可下架');
    if (it.status === 'locked') return fail('该商品有进行中的订单，请先完成或取消订单');

    it.status = 'offline';
    closePendingClaims(it.id, '信息已下架，认领申请自动关闭');
    pushTl(it, u.role === 'admin' ? '管理员下架' : '发布者撤回', u, note || '信息已下架');
    save();
    return ok(it);
  }

  function incrementViews(itemId) {
    var it = getItem(itemId);
    if (!it) return;
    it.views = (it.views || 0) + 1;
    save();
  }

  /* ---------- 认领 ---------- */
  function submitClaim(itemId, p) {
    var u = session();
    if (!u) return fail('请先登录');
    if (u.status === 'banned') return fail('账号已被封禁，无法提交认领');

    var it = getItem(itemId);
    if (!it) return fail('信息不存在');
    if (it.type === 'sale') return fail('二手商品请直接下单购买');
    if (it.authorId === u.id) return fail('不能认领自己发布的信息');
    if (['online', 'claiming'].indexOf(it.status) < 0) return fail('该信息当前不可认领');

    var dup = db.claims.some(function (c) {
      return c.itemId === itemId && c.applicantId === u.id && c.status === 'pending';
    });
    if (dup) return fail('你已提交过认领申请，请等待核实');

    var desc = String(p.desc || '').trim();
    if (desc.length < 10) return fail('请填写不少于 10 字的物品特征说明');
    if (desc.length > 500) return fail('物品特征说明不能超过 500 个字');

    var claim = {
      id: uid('CL'),
      itemId: itemId,
      itemTitle: it.title,
      applicantId: u.id,
      applicantName: u.name,
      contact: String(p.contact || u.studentId).trim(),
      desc: desc,
      status: 'pending',
      createdAt: nowISO(),
      handledBy: '',
      timeline: [entry('提交认领申请', u, '等待发布者核实')]
    };

    db.claims.unshift(claim);
    if (it.status === 'online') it.status = 'claiming';
    pushTl(it, '收到认领申请', u, '申请人：' + u.name + '，待核实');
    save();
    return ok(claim);
  }

  function reviewClaim(claimId, approve, note) {
    var u = session();
    if (!u) return fail('请先登录');

    var c = db.claims.filter(function (x) { return x.id === claimId; })[0];
    if (!c) return fail('认领申请不存在');
    if (c.status !== 'pending') return fail('该申请已处理');

    var it = getItem(c.itemId);
    if (!it) return fail('关联信息不存在');
    if (it.status === 'offline') return fail('该信息已下架，认领申请已关闭');
    if (it.status === 'done') return fail('该信息已办结，无需再处理认领');
    if (u.role !== 'admin' && it.authorId !== u.id) return fail('仅发布者或管理员可核实认领');

    c.handledBy = u.name;
    c.status = approve ? 'approved' : 'rejected';
    c.timeline.push(entry(approve ? '认领通过' : '认领驳回', u, note || ''));

    if (approve) {
      it.status = 'done';
      pushTl(it, '认领通过', u, '物品已归还 ' + c.applicantName);
      db.claims.forEach(function (x) {
        if (x.itemId === it.id && x.status === 'pending' && x.id !== c.id) {
          x.status = 'rejected';
          x.handledBy = '系统';
          x.timeline.push(entry('系统自动驳回', { name: '系统' }, '同一物品已有认领通过'));
        }
      });
    } else {
      var stillPending = db.claims.some(function (x) {
        return x.itemId === it.id && x.status === 'pending';
      });
      if (!stillPending && it.status === 'claiming') {
        it.status = 'online';
        pushTl(it, '恢复公示', { name: '系统' }, '认领申请被驳回，信息重新公示');
      }
    }

    save();
    return ok(c);
  }

  /* ---------- 交易订单 ---------- */
  function createOrder(itemId, p) {
    var u = session();
    if (!u) return fail('请先登录');
    if (u.status === 'banned') return fail('账号已被封禁，无法下单');

    var it = getItem(itemId);
    if (!it) return fail('商品不存在');
    if (it.type !== 'sale') return fail('该信息不是二手商品');
    if (it.authorId === u.id) return fail('不能购买自己发布的商品');
    if (it.status !== 'online') return fail('该商品当前不可交易');

    p = p || {};
    if (String(p.place || '').trim().length > 50) return fail('交易地点不能超过 50 个字');
    if (String(p.note || '').trim().length > 200) return fail('留言不能超过 200 个字');
    var order = {
      id: uid('OD'),
      itemId: it.id,
      itemTitle: it.title,
      buyerId: u.id,
      buyerName: u.name,
      sellerId: it.authorId,
      sellerName: it.authorName,
      price: it.price,
      place: String(p.place || '').trim() || '校内自提（待约定）',
      note: String(p.note || '').trim(),
      status: 'pending',
      createdAt: nowISO(),
      finishedAt: null,
      timeline: [entry('买家下单', u, '等待卖家确认')]
    };

    it.status = 'locked';
    pushTl(it, '买家下单锁定', u, '买家：' + u.name + '，待卖家确认');
    db.orders.unshift(order);
    save();
    return ok(order);
  }

  function updateOrder(orderId, action) {
    var u = session();
    if (!u) return fail('请先登录');

    var o = db.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o) return fail('订单不存在');

    var it = getItem(o.itemId);
    var isBuyer = u.id === o.buyerId;
    var isSeller = u.id === o.sellerId;
    var isAdmin = u.role === 'admin';

    if (action === 'confirm') {
      if (!isSeller && !isAdmin) return fail('仅卖家可确认订单');
      if (o.status !== 'pending') return fail('当前订单状态不允许确认');
      o.status = 'trading';
      o.timeline.push(entry('卖家确认，交易中', u, '请按约定地点当面交易'));
      if (it) pushTl(it, '交易进行中', u, '买家：' + o.buyerName);
    } else if (action === 'done') {
      if (!isBuyer && !isAdmin) return fail('仅买家可确认完成');
      if (o.status !== 'trading') return fail('请等待卖家确认后再确认完成');
      o.status = 'done';
      o.finishedAt = nowISO();
      o.timeline.push(entry('买家确认完成', u, '成交价 ¥' + o.price));
      if (it) {
        it.status = 'sold';
        pushTl(it, '交易完成', u, '成交价 ¥' + o.price);
      }
    } else if (action === 'cancel') {
      if (!isBuyer && !isSeller && !isAdmin) return fail('无权取消该订单');
      if (o.status === 'done') return fail('已完成的订单不可取消');
      if (o.status === 'cancelled') return fail('订单已取消');
      o.status = 'cancelled';
      o.timeline.push(entry('订单取消', u, '商品恢复在售'));
      if (it && it.status === 'locked') {
        it.status = 'online';
        pushTl(it, '恢复到售', u, '交易取消，商品重新上架');
      }
    } else {
      return fail('未知的订单操作');
    }

    save();
    return ok(o);
  }

  /* ---------- 举报 ---------- */
  function submitReport(p) {
    var u = session();
    if (!u) return fail('请先登录');
    if (REPORT_REASONS.indexOf(p.reason) < 0) return fail('请选择举报原因');

    var detail = String(p.detail || '').trim();
    if (detail.length < 5) return fail('请补充不少于 5 字的问题说明');
    if (detail.length > 500) return fail('问题说明不能超过 500 个字');
    if (['item', 'user'].indexOf(p.targetType) < 0) return fail('举报对象类型不正确');

    var targetName = '';
    if (p.targetType === 'item') {
      var it = getItem(p.targetId);
      if (!it) return fail('举报对象不存在');
      if (it.authorId === u.id) return fail('不能举报自己发布的信息');
      targetName = it.title;
    } else {
      var t = db.users.filter(function (x) { return x.id === p.targetId; })[0];
      if (!t) return fail('举报对象不存在');
      if (t.id === u.id) return fail('不能举报自己');
      targetName = t.name;
    }

    var dup = db.reports.some(function (r) {
      return r.targetType === p.targetType && r.targetId === p.targetId && r.reporterId === u.id && r.status === 'pending';
    });
    if (dup) return fail('你已提交过举报，平台正在处理中');

    var r = {
      id: uid('RP'),
      targetType: p.targetType,
      targetId: p.targetId,
      targetName: targetName,
      reason: p.reason,
      detail: detail,
      reporterId: u.id,
      reporterName: u.name,
      status: 'pending',
      createdAt: nowISO(),
      handledBy: '',
      handledAt: null,
      timeline: [entry('提交举报', u, p.reason)]
    };

    db.reports.unshift(r);
    save();
    return ok(r);
  }

  function handleReport(reportId, action, note) {
    var u = session();
    if (!u || u.role !== 'admin') return fail('仅平台管理员可处理举报');

    var r = db.reports.filter(function (x) { return x.id === reportId; })[0];
    if (!r) return fail('举报不存在');
    if (r.status !== 'pending') return fail('该举报已处理');

    if (action === 'reject') {
      r.status = 'rejected';
      r.timeline.push(entry('举报不成立', u, note || '证据不足，维持现状'));
    } else if (action === 'offline') {
      if (r.targetType !== 'item') return fail('该举报针对用户，请使用封禁处理');
      var it = getItem(r.targetId);
      if (!it) return fail('关联信息不存在，无法下架');
      if (it.status === 'locked') return fail('该商品有进行中的订单，请先取消订单再下架');
      if (['offline', 'sold', 'done'].indexOf(it.status) >= 0) return fail('该信息当前状态不可下架');
      it.status = 'offline';
      closePendingClaims(it.id, '信息因违规被下架，认领申请自动关闭');
      pushTl(it, '违规下架', u, note || ('举报成立：' + r.reason));
      r.status = 'resolved';
      r.timeline.push(entry('举报成立，内容下架', u, note || ('原因：' + r.reason)));
    } else if (action === 'ban') {
      if (r.targetType !== 'user') return fail('该举报针对信息，请使用下架处理');
      var t = db.users.filter(function (x) { return x.id === r.targetId; })[0];
      if (!t) return fail('关联用户不存在，无法封禁');
      if (t.role === 'admin') return fail('不能封禁管理员账号');
      t.status = 'banned';
      t.bannedAt = nowISO();
      r.status = 'resolved';
      r.timeline.push(entry('举报成立，用户封禁', u, note || ('原因：' + r.reason)));
    } else {
      return fail('未知的处理方式');
    }

    r.handledBy = u.name;
    r.handledAt = nowISO();
    save();
    return ok(r);
  }

  function setUserStatus(userId, status) {
    var u = session();
    if (!u || u.role !== 'admin') return fail('仅平台管理员可操作');
    var t = db.users.filter(function (x) { return x.id === userId; })[0];
    if (!t) return fail('用户不存在');
    if (t.role === 'admin') return fail('不能操作管理员账号');
    t.status = status;
    t.bannedAt = status === 'banned' ? nowISO() : null;
    save();
    return ok(t);
  }

  /* ---------- 统计看板 ---------- */
  function counters() {
    return {
      pendingItems: db.items.filter(function (i) { return i.status === 'pending'; }).length,
      pendingReports: db.reports.filter(function (r) { return r.status === 'pending'; }).length,
      pendingClaims: db.claims.filter(function (c) { return c.status === 'pending'; }).length
    };
  }

  function stats() {
    var items = db.items;
    var claims = db.claims;
    var orders = db.orders;
    var doneOrders = orders.filter(function (o) { return o.status === 'done'; });

    var approvedClaims = claims.filter(function (c) { return c.status === 'approved'; }).length;
    var handledClaims = claims.filter(function (c) { return c.status !== 'pending'; }).length;
    var claimRate = claims.length ? Math.round(approvedClaims / claims.length * 100) : 0;

    var salesAmount = doneOrders.reduce(function (s, o) { return s + Number(o.price || 0); }, 0);

    var cycleSum = 0, cycleN = 0;
    doneOrders.forEach(function (o) {
      if (o.finishedAt) {
        cycleSum += (new Date(o.finishedAt) - new Date(o.createdAt)) / 86400000;
        cycleN += 1;
      }
    });

    // 近 7 日发布趋势
    var trend = [];
    for (var d = 6; d >= 0; d--) {
      var day = new Date();
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - d);
      var next = new Date(day.getTime() + 86400000);
      var inDay = items.filter(function (i) {
        var t = new Date(i.createdAt);
        return t >= day && t < next;
      });
      trend.push({
        label: (day.getMonth() + 1) + '/' + day.getDate(),
        lostfound: inDay.filter(function (i) { return i.type !== 'sale'; }).length,
        sale: inDay.filter(function (i) { return i.type === 'sale'; }).length,
        total: inDay.length
      });
    }

    // 分类分布
    var catMap = {};
    items.forEach(function (i) { catMap[i.category] = (catMap[i.category] || 0) + 1; });
    var categories = Object.keys(catMap).map(function (k) {
      return { name: k, count: catMap[k] };
    }).sort(function (a, b) { return b.count - a.count; });

    var onlineCount = items.filter(function (i) {
      return i.status === 'online' || i.status === 'claiming' || i.status === 'locked';
    }).length;

    var reviewed = items.filter(function (i) { return i.status !== 'pending'; }).length;

    return {
      totalItems: items.length,
      onlineCount: onlineCount,
      reviewed: reviewed,
      claimTotal: claims.length,
      claimApproved: approvedClaims,
      claimHandled: handledClaims,
      claimRate: claimRate,
      orderTotal: orders.length,
      orderDone: doneOrders.length,
      salesAmount: salesAmount,
      avgCycle: cycleN ? (cycleSum / cycleN).toFixed(1) : '—',
      trend: trend,
      categories: categories,
      reportTotal: db.reports.length,
      reportPending: db.reports.filter(function (r) { return r.status === 'pending'; }).length,
      bannedUsers: db.users.filter(function (u) { return u.status === 'banned'; }).length
    };
  }

  /* ---------- 初始化 ---------- */
  init();

  window.Store = {
    CATEGORIES: CATEGORIES,
    CAMPUSES: CAMPUSES,
    REPORT_REASONS: REPORT_REASONS,
    ITEM_STATUS: ITEM_STATUS,
    CLAIM_STATUS: CLAIM_STATUS,
    ORDER_STATUS: ORDER_STATUS,
    REPORT_STATUS: REPORT_STATUS,
    TYPE_LABEL: TYPE_LABEL,

    session: session,
    login: login,
    logout: logout,
    demoAccounts: demoAccounts,

    users: function () { return db.users.slice(); },
    userById: function (id) {
      return db.users.filter(function (u) { return u.id === id; })[0] || null;
    },
    items: function () { return db.items.slice(); },
    getItem: getItem,
    statusLabel: statusLabel,
    searchItems: searchItems,
    claims: function () { return db.claims.slice(); },
    claimsForItem: claimsForItem,
    myClaims: myClaims,
    orders: function () { return db.orders.slice(); },
    reports: function () { return db.reports.slice(); },

    publish: publish,
    reviewItem: reviewItem,
    takeDown: takeDown,
    incrementViews: incrementViews,
    submitClaim: submitClaim,
    reviewClaim: reviewClaim,
    createOrder: createOrder,
    updateOrder: updateOrder,
    submitReport: submitReport,
    handleReport: handleReport,
    setUserStatus: setUserStatus,
    counters: counters,
    stats: stats,

    reset: function () {
      try { localStorage.removeItem(DB_KEY); } catch (e) { /* ignore */ }
      db = seedDb();
      save();
    }
  };
})();

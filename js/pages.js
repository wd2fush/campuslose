/* =========================================================
 * pages.js —— 页面渲染
 * 路由参数由 app.js 传入；交互统一走 App.onClick 代理
 * ========================================================= */
(function () {
  'use strict';

  var S = window.Store;
  var U = window.UI;

  function go(hash) { location.hash = hash; }

  function rerender() { window.App.render(); }

  /* ---------------- 公共组件 ---------------- */

  function itemCard(it) {
    var typeTag = it.type === 'sale'
      ? '<span class="tag sale">出售</span>'
      : (it.type === 'found' ? '<span class="tag found">招领</span>' : '<span class="tag">寻物</span>');

    return '<a class="item-card card" href="#/item/' + it.id + '">' +
      '<div class="thumb" style="--thumb:' + U.thumb(it.category) + '">' +
        '<span class="thumb-badge">' + U.esc(it.campus) + '</span>' +
        U.emoji(it.category) +
      '</div>' +
      '<div class="item-body">' +
        '<div class="row-gap">' + typeTag + U.itemBadge(it) + '</div>' +
        '<h3>' + U.esc(it.title) + '</h3>' +
        '<div class="desc">' + U.esc(it.desc) + '</div>' +
        '<div class="item-foot">' +
          (it.type === 'sale'
            ? '<span class="price">' + U.money(it.price) + '</span>'
            : '<span class="muted">' + U.esc(it.category) + '</span>') +
          '<span class="nowrap">' + U.relTime(it.createdAt) + '</span>' +
        '</div>' +
      '</div>' +
    '</a>';
  }

  function timelineHtml(list) {
    return '<ul class="timeline">' + list.map(function (t) {
      return '<li>' +
        '<div class="tl-action">' + U.esc(t.action) + '</div>' +
        '<div class="tl-meta">' + U.esc(t.by) + ' · ' + U.fmtDateTime(t.at) + '</div>' +
        (t.note ? '<div class="tl-note">' + U.esc(t.note) + '</div>' : '') +
      '</li>';
    }).join('') + '</ul>';
  }

  function loginPrompt(title, text) {
    return '<div class="card" style="max-width:560px;margin:40px auto;padding:40px 32px;text-align:center">' +
      '<div style="font-size:34px;margin-bottom:12px">🔐</div>' +
      '<h2 style="font-size:20px;margin-bottom:8px">' + U.esc(title) + '</h2>' +
      '<p class="muted" style="font-size:13px;margin-bottom:22px">' + U.esc(text) + '</p>' +
      '<a class="btn btn-primary" href="#/login">立即登录</a>' +
      '<a class="btn btn-ghost" href="#/lost" style="margin-left:8px">先去逛逛</a>' +
    '</div>';
  }

  function userStatCard(user) {
    var items = S.items().filter(function (i) { return i.authorId === user.id; });
    var done = items.filter(function (i) { return i.status === 'done' || i.status === 'sold'; }).length;
    return '<div class="card side-card">' +
      '<div class="side-head">' + U.avatar(user.name, user.avatar, true) +
        '<div><div class="name">' + U.esc(user.name) + '</div>' +
        '<div class="role">' + (user.role === 'admin' ? '平台管理员' : '认证学生 · ' + U.esc(user.campus)) + '</div></div>' +
      '</div>' +
      '<ul class="side-list">' +
        '<li><span>累计发布</span><b>' + items.length + ' 条</b></li>' +
        '<li><span>已完成流转</span><b>' + done + ' 条</b></li>' +
        '<li><span>账号状态</span><b>' + (user.status === 'banned' ? '已封禁' : '正常') + '</b></li>' +
      '</ul>' +
    '</div>';
  }

  /* ---------------- 列表页（失物招领 / 二手市场） ---------------- */

  var LIST_CONFIG = {
    lost: {
      title: '失物招领',
      sub: '丢了东西、捡到东西都在这里登记，认领需发布者核实，每一步都留痕',
      scope: 'lostfound',
      showSub: true,
      showPrice: false
    },
    market: {
      title: '二手市场',
      sub: '校内当面交易，下单锁定、卖家确认、买家验收，订单全程可追溯',
      scope: 'sale',
      showSub: false,
      showPrice: true
    }
  };

  function listPage(root, key) {
    var cfg = LIST_CONFIG[key];
    var state = {
      q: '', category: '', campus: '', days: 0, sort: 'new',
      sub: 'all', priceMin: '', priceMax: ''
    };

    var dayChips = [
      { v: 0, t: '全部时间' }, { v: 1, t: '24 小时' }, { v: 3, t: '3 天内' },
      { v: 7, t: '7 天内' }, { v: 30, t: '30 天内' }
    ];

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1>' + cfg.title + '</h1><p class="sub">' + cfg.sub + '</p></div>' +
        '<a class="btn btn-primary" href="#/publish">+ 发布信息</a>' +
      '</div>' +

      '<div class="card filter-card">' +
        '<div class="filter-row">' +
          '<div class="search-box"><span class="icon">🔍</span>' +
            '<input id="fq" placeholder="搜索物品名称、地点、特征、发布人…">' +
          '</div>' +
          '<select class="select" id="fcategory"><option value="">全部分类</option>' +
            S.CATEGORIES.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('') +
          '</select>' +
          '<select class="select" id="fcampus"><option value="">全部校区</option>' +
            S.CAMPUSES.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('') +
          '</select>' +
          '<select class="select" id="fsort">' +
            '<option value="new">最新发布</option>' +
            '<option value="hot">浏览最多</option>' +
            (cfg.showPrice
              ? '<option value="priceAsc">价格从低到高</option><option value="priceDesc">价格从高到低</option>'
              : '') +
          '</select>' +
          '<button class="btn btn-soft btn-sm" id="freset">重置</button>' +
        '</div>' +

        '<div class="filter-divider"></div>' +

        '<div class="filter-row">' +
          (cfg.showSub
            ? '<div class="chip-group" id="fsub">' +
                '<button class="chip on" data-sub="all">全部</button>' +
                '<button class="chip" data-sub="lost">寻物</button>' +
                '<button class="chip" data-sub="found">招领</button>' +
              '</div><div style="width:1px;height:20px;background:var(--line)"></div>'
            : '') +
          '<span class="filter-hint">发布时间</span>' +
          '<div class="chip-group" id="fdays">' +
            dayChips.map(function (d, i) {
              return '<button class="chip' + (i === 0 ? ' on' : '') + '" data-day="' + d.v + '">' + d.t + '</button>';
            }).join('') +
          '</div>' +
          (cfg.showPrice
            ? '<div class="price-range" style="margin-left:auto">' +
                '<input id="fmin" type="number" min="0" placeholder="最低价">' +
                '<span class="muted">—</span>' +
                '<input id="fmax" type="number" min="0" placeholder="最高价">' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      '<div class="result-bar">' +
        '<span id="fcount"></span>' +
        '<span class="muted">支持「分类 + 校区 + 时间' + (cfg.showPrice ? ' + 价格' : '') + '」组合筛选</span>' +
      '</div>' +
      '<div class="item-grid" id="fresults"></div>';

    var results = root.querySelector('#fresults');
    var countEl = root.querySelector('#fcount');

    function refresh() {
      var filter = {
        q: state.q,
        category: state.category,
        campus: state.campus,
        days: state.days,
        sort: state.sort,
        priceMin: state.priceMin,
        priceMax: state.priceMax
      };
      filter.type = cfg.scope === 'sale' ? 'sale' : (state.sub === 'all' ? 'lostfound' : state.sub);

      var list = S.searchItems(filter);
      countEl.innerHTML = '共 <b>' + list.length + '</b> 条结果';

      if (!list.length) {
        results.innerHTML = '<div class="card" style="grid-column:1/-1">' +
          U.empty('🔍', '没有找到匹配的信息', '试着放宽筛选条件，或者成为第一个发布的人') + '</div>';
        return;
      }
      results.innerHTML = list.map(itemCard).join('');
    }

    var qInput = root.querySelector('#fq');
    qInput.addEventListener('input', U.debounce(function () {
      state.q = qInput.value.trim();
      refresh();
    }, 200));

    root.querySelector('#fcategory').addEventListener('change', function (e) {
      state.category = e.target.value; refresh();
    });
    root.querySelector('#fcampus').addEventListener('change', function (e) {
      state.campus = e.target.value; refresh();
    });
    root.querySelector('#fsort').addEventListener('change', function (e) {
      state.sort = e.target.value; refresh();
    });

    root.querySelector('#fdays').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-day]');
      if (!btn) return;
      state.days = Number(btn.getAttribute('data-day'));
      root.querySelectorAll('#fdays .chip').forEach(function (c) { c.classList.remove('on'); });
      btn.classList.add('on');
      refresh();
    });

    var subBox = root.querySelector('#fsub');
    if (subBox) {
      subBox.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-sub]');
        if (!btn) return;
        state.sub = btn.getAttribute('data-sub');
        subBox.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('on'); });
        btn.classList.add('on');
        refresh();
      });
    }

    if (cfg.showPrice) {
      var minEl = root.querySelector('#fmin');
      var maxEl = root.querySelector('#fmax');
      var onPrice = U.debounce(function () {
        state.priceMin = minEl.value === '' ? '' : Number(minEl.value);
        state.priceMax = maxEl.value === '' ? '' : Number(maxEl.value);
        refresh();
      }, 260);
      minEl.addEventListener('input', onPrice);
      maxEl.addEventListener('input', onPrice);
    }

    root.querySelector('#freset').addEventListener('click', function () {
      state = { q: '', category: '', campus: '', days: 0, sort: 'new', sub: 'all', priceMin: '', priceMax: '' };
      root.querySelector('#fq').value = '';
      root.querySelector('#fcategory').value = '';
      root.querySelector('#fcampus').value = '';
      root.querySelector('#fsort').value = 'new';
      if (cfg.showPrice) { root.querySelector('#fmin').value = ''; root.querySelector('#fmax').value = ''; }
      root.querySelectorAll('#fdays .chip').forEach(function (c, i) { c.classList.toggle('on', i === 0); });
      if (subBox) subBox.querySelectorAll('.chip').forEach(function (c, i) { c.classList.toggle('on', i === 0); });
      refresh();
    });

    refresh();
  }

  /* ---------------- 详情页 ---------------- */

  function openClaimModal(it, me) {
    U.openModal({
      title: '提交认领申请',
      desc: '发布者会核实你描述的特征，请写得具体一些',
      body:
        '<div class="field"><label>物品特征说明<i>*</i></label>' +
          '<textarea class="textarea" id="cDesc" placeholder="例如：伞柄内侧有手写的名字，伞面右下角有一处小破洞…"></textarea>' +
          '<div class="hint">不少于 10 个字，描述越准确越容易通过</div>' +
        '</div>' +
        '<div class="field" style="margin-bottom:0"><label>联系方式</label>' +
          '<input class="input" id="cContact" value="' + U.esc(me.studentId) + '" placeholder="手机号 / 微信 / 学号">' +
        '</div>',
      actions: [
        { text: '取消', cls: 'btn-ghost' },
        {
          text: '提交申请', cls: 'btn-primary',
          onClick: function (close, root) {
            var r = S.submitClaim(it.id, {
              desc: root.querySelector('#cDesc').value,
              contact: root.querySelector('#cContact').value
            });
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            close();
            U.toast('认领申请已提交，等待发布者核实', 'ok');
            rerender();
          }
        }
      ]
    });
  }

  function openOrderModal(it) {
    U.openModal({
      title: '确认下单',
      desc: '下单后商品会被锁定，请与卖家约定当面交易',
      body:
        '<div class="field"><label>交易地点</label>' +
          '<input class="input" id="oPlace" value="' + U.esc(it.location) + '" placeholder="例如：主校区西门">' +
        '</div>' +
        '<div class="field" style="margin-bottom:0"><label>给卖家留言</label>' +
          '<textarea class="textarea" id="oNote" style="min-height:70px" placeholder="方便交易的时间，或者其他约定"></textarea>' +
        '</div>' +
        '<div class="banner info" style="margin:16px 0 0"><span>💡</span><div>当面验货后再确认完成，避免私下转账。成交后商品会自动标记为已售出。</div></div>',
      actions: [
        { text: '取消', cls: 'btn-ghost' },
        {
          text: '确认下单（' + U.money(it.price) + '）', cls: 'btn-primary',
          onClick: function (close, root) {
            var r = S.createOrder(it.id, {
              place: root.querySelector('#oPlace').value,
              note: root.querySelector('#oNote').value
            });
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            close();
            U.toast('下单成功，等待卖家确认', 'ok');
            go('#/my/orders');
          }
        }
      ]
    });
  }

  function openReportModal(targetType, targetId) {
    U.openModal({
      title: '举报违规内容',
      desc: '举报会进入后台审核队列，请如实描述问题',
      body:
        '<div class="field"><label>举报原因<i>*</i></label>' +
          '<select class="select" id="rReason" style="width:100%">' +
            S.REPORT_REASONS.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        '<div class="field" style="margin-bottom:0"><label>问题说明<i>*</i></label>' +
          '<textarea class="textarea" id="rDetail" style="min-height:80px" placeholder="请补充具体情况，例如在哪看到、有什么问题"></textarea>' +
        '</div>',
      actions: [
        { text: '取消', cls: 'btn-ghost' },
        {
          text: '提交举报', cls: 'btn-danger',
          onClick: function (close, root) {
            var r = S.submitReport({
              targetType: targetType,
              targetId: targetId,
              reason: root.querySelector('#rReason').value,
              detail: root.querySelector('#rDetail').value
            });
            if (!r.ok) { U.toast(r.msg, 'err'); return; }
            close();
            U.toast('举报已提交，平台会尽快处理', 'ok');
          }
        }
      ]
    });
  }

  function detailPage(root, id) {
    var it = S.getItem(id);
    if (!it) {
      root.innerHTML = '<div class="card" style="margin-top:20px">' +
        U.empty('🧭', '信息不存在或已被删除', '可能已被发布者撤回') +
        '<div style="text-align:center;padding-bottom:30px"><a class="btn btn-ghost" href="#/lost">返回列表</a></div></div>';
      return;
    }

    var me = S.session();
    var isOwner = me && me.id === it.authorId;
    var isAdmin = me && me.role === 'admin';

    // 待审核 / 已下架内容不公开展示：仅发布者、管理员及关联人（申请人、买卖双方）可见
    if ((it.status === 'pending' || it.status === 'offline') && !isOwner && !isAdmin) {
      var related = !!me && (
        S.claimsForItem(it.id).some(function (c) { return c.applicantId === me.id; }) ||
        S.orders().some(function (o) { return o.itemId === it.id && (o.buyerId === me.id || o.sellerId === me.id); })
      );
      if (!related) {
        root.innerHTML = '<div class="card" style="margin-top:20px">' +
          U.empty('🔒', it.status === 'pending' ? '该信息正在等待平台审核' : '该信息已被下架',
            it.status === 'pending' ? '审核通过后才会公开展示' : '如有疑问可在个人中心查看处理记录') +
          '<div style="text-align:center;padding-bottom:30px"><a class="btn btn-ghost" href="#/lost">返回列表</a></div></div>';
        return;
      }
    }

    S.incrementViews(id);

    var claims = S.claimsForItem(it.id);
    var myClaim = me ? claims.filter(function (c) { return c.applicantId === me.id; })[0] : null;
    var order = S.orders().filter(function (o) { return o.itemId === it.id && o.status !== 'cancelled'; })[0];
    var author = S.userById(it.authorId);

    var typeTag = it.type === 'sale'
      ? '<span class="tag sale">出售</span>'
      : (it.type === 'found' ? '<span class="tag found">招领</span>' : '<span class="tag">寻物</span>');

    /* 侧栏操作 */
    var actions = [];

    if (!me) {
      actions.push('<a class="btn btn-primary btn-block" href="#/login">登录后操作</a>');
    } else if (isAdmin && it.status === 'pending') {
      actions.push('<button class="btn btn-primary btn-block" data-act="item-ok" data-id="' + it.id + '">审核通过并上架</button>');
      actions.push('<button class="btn btn-danger-soft btn-block" data-act="item-no" data-id="' + it.id + '">审核驳回</button>');
    } else {
      if (it.type !== 'sale' && !isOwner && ['online', 'claiming'].indexOf(it.status) >= 0) {
        actions.push('<button class="btn btn-primary btn-block" data-act="claim" data-id="' + it.id + '">我要认领</button>');
      }
      if (it.type === 'sale' && !isOwner && it.status === 'online') {
        actions.push('<button class="btn btn-primary btn-block" data-act="order" data-id="' + it.id + '">立即下单 · ' + U.money(it.price) + '</button>');
      }
      if (isOwner && ['online', 'claiming'].indexOf(it.status) >= 0) {
        actions.push('<button class="btn btn-ghost btn-block" data-act="takedown" data-id="' + it.id + '">下架该信息</button>');
      }
      if (isAdmin && ['online', 'claiming'].indexOf(it.status) >= 0) {
        actions.push('<button class="btn btn-danger-soft btn-block" data-act="takedown" data-id="' + it.id + '">管理员下架</button>');
      }
      if (!isOwner) {
        actions.push('<button class="btn btn-soft btn-block" data-act="report" data-id="' + it.id + '">举报该信息</button>');
      }
      if (isOwner && it.status === 'pending') {
        actions.push('<div class="tips" style="text-align:center">信息正在等待平台审核</div>');
      }
      if (order && me && (me.id === order.buyerId || me.id === order.sellerId || isAdmin)) {
        actions.push('<a class="btn btn-dark btn-block" href="#/my/orders">查看关联订单</a>');
      }
    }

    /* 认领申请区块 */
    var claimBlock = '';
    if ((isOwner || isAdmin) && claims.length) {
      claimBlock =
        '<div class="block-title">认领申请（' + claims.length + '）</div>' +
        claims.map(function (c) {
          var btns = '';
          if (c.status === 'pending') {
            btns = '<div class="cell-actions">' +
              '<button class="btn btn-sm btn-primary" data-act="claim-ok" data-id="' + c.id + '">通过</button>' +
              '<button class="btn btn-sm btn-danger-soft" data-act="claim-no" data-id="' + c.id + '">驳回</button>' +
            '</div>';
          }
          return '<div class="mini-row">' +
            U.avatar(c.applicantName, '#4b5762') +
            '<div class="grow">' +
              '<div class="t">' + U.esc(c.applicantName) + ' · ' + U.esc(c.contact) + '</div>' +
              '<div class="s">' + U.esc(c.desc) + '</div>' +
              '<div class="s">' + U.fmtDateTime(c.createdAt) + (c.handledBy ? ' · 处理人 ' + U.esc(c.handledBy) : '') + '</div>' +
            '</div>' +
            U.badge(c.status, S.CLAIM_STATUS[c.status]) + btns +
          '</div>';
        }).join('');
    } else if (myClaim) {
      claimBlock =
        '<div class="block-title">我的认领申请</div>' +
        '<div class="banner info"><span>📌</span><div>' +
          U.badge(myClaim.status, S.CLAIM_STATUS[myClaim.status]) +
          ' 提交于 ' + U.fmtDateTime(myClaim.createdAt) + '，' +
          (myClaim.status === 'pending' ? '等待发布者核实特征描述' : myClaim.status === 'approved' ? '已完成归还' : '未通过核实') +
        '</div></div>';
    }

    var orderBlock = '';
    if (order) {
      orderBlock =
        '<div class="block-title">交易订单</div>' +
        '<div class="mini-row">' +
          '<div class="grow">' +
            '<div class="t">' + U.esc(order.id) + ' · ' + U.money(order.price) + '</div>' +
            '<div class="s">买家 ' + U.esc(order.buyerName) + ' / 卖家 ' + U.esc(order.sellerName) + '</div>' +
            '<div class="s">地点：' + U.esc(order.place) + (order.note ? ' · ' + U.esc(order.note) : '') + '</div>' +
          '</div>' +
          U.badge(order.status, S.ORDER_STATUS[order.status]) +
        '</div>';
    }

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1 style="font-size:21px">信息详情</h1>' +
          '<p class="sub">编号 ' + U.esc(it.id) + ' · 发布于 ' + U.fmtDateTime(it.createdAt) + ' · ' + it.views + ' 次浏览</p>' +
        '</div>' +
        '<a class="btn btn-ghost" href="' + (it.type === 'sale' ? '#/market' : '#/lost') + '">← 返回列表</a>' +
      '</div>' +

      '<div class="detail-layout">' +
        '<div class="card detail-main">' +
          '<div class="detail-hero" style="--thumb:' + U.thumb(it.category) + '">' + U.emoji(it.category) + '</div>' +
          '<div class="detail-body">' +
            '<div class="detail-badges">' + typeTag + U.itemBadge(it) +
              '<span class="muted">' + U.esc(it.category) + '</span></div>' +
            '<h2 class="detail-title">' + U.esc(it.title) + '</h2>' +

            '<div class="meta-grid">' +
              '<div class="meta-item"><span>所在校区</span><b>' + U.esc(it.campus) + '</b></div>' +
              '<div class="meta-item"><span>具体位置</span><b>' + U.esc(it.location) + '</b></div>' +
              (it.type === 'sale'
                ? '<div class="meta-item"><span>出售价格</span><b style="color:var(--red)">' + U.money(it.price) + '</b></div>'
                : '<div class="meta-item"><span>物品分类</span><b>' + U.esc(it.category) + '</b></div>') +
              '<div class="meta-item"><span>联系方式</span><b>' + U.esc(it.contact) + '</b></div>' +
            '</div>' +

            '<div class="detail-desc">' + U.esc(it.desc) + '</div>' +

            '<div class="block-title">流转记录（' + it.timeline.length + ' 步）</div>' +
            timelineHtml(it.timeline) +

            claimBlock + orderBlock +
          '</div>' +
        '</div>' +

        '<aside>' +
          userStatCard(author) +
          '<div class="card side-card">' +
            '<div class="section-title">可执行操作</div>' +
            '<div class="action-stack">' + actions.join('') + '</div>' +
          '</div>' +
          '<div class="card side-card">' +
            '<div class="section-title">安全提示</div>' +
            '<div class="tips">' +
              '<b>认领</b>：发布者会核对物品细节，请勿冒领。<br>' +
              '<b>交易</b>：仅支持校内当面交易，先验货后确认。<br>' +
              '<b>维权</b>：遇到虚假信息或骚扰，可在本页举报，平台会下架内容并处理账号。' +
            '</div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    window.App.onClick = function (el) {
      var act = el.getAttribute('data-act');
      var id2 = el.getAttribute('data-id');

      if (act === 'claim') openClaimModal(it, me);
      else if (act === 'order') openOrderModal(it);
      else if (act === 'report') openReportModal('item', it.id);
      else if (act === 'claim-ok' || act === 'claim-no') {
        var approve = act === 'claim-ok';
        U.confirm({
          title: approve ? '确认通过该认领申请？' : '确认驳回该认领申请？',
          desc: approve ? '通过后信息将标记为已办结，其余待处理申请会自动驳回。' : '驳回后若没有其他待处理申请，信息会恢复公示。',
          okText: approve ? '通过' : '驳回',
          danger: !approve
        }).then(function (yes) {
          if (!yes) return;
          var r = S.reviewClaim(id2, approve, approve ? '特征描述一致，同意归还' : '特征描述不符');
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast(approve ? '已通过认领，物品标记为已办结' : '已驳回该申请', 'ok');
          rerender();
        });
      } else if (act === 'item-ok') {
        var r1 = S.reviewItem(id2, true);
        if (!r1.ok) { U.toast(r1.msg, 'err'); return; }
        U.toast('审核通过，信息已上架', 'ok');
        rerender();
      } else if (act === 'item-no') {
        U.reasonModal({
          title: '驳回该发布',
          desc: '驳回后信息会下架，发布者可修改后重新提交',
          label: '驳回原因',
          placeholder: '例如：描述信息不足，缺少物品特征',
          okText: '确认驳回',
          danger: true
        }).then(function (note) {
          if (note === null) return;
          var r = S.reviewItem(id2, false, note);
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast('已驳回并下架', 'ok');
          rerender();
        });
      } else if (act === 'takedown') {
        U.confirm({
          title: '确认下架该信息？',
          desc: '下架后信息不再出现在列表中，流转记录仍会保留。',
          okText: '确认下架',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          var r = S.takeDown(id2, '手动下架');
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast('信息已下架', 'ok');
          rerender();
        });
      }
    };
  }

  /* ---------------- 发布页 ---------------- */

  function publishPage(root) {
    var me = S.session();
    if (!me) {
      root.innerHTML = loginPrompt('登录后才能发布', '平台要求每条信息都绑定真实账号，便于追溯与追责。');
      return;
    }
    if (me.status === 'banned') {
      root.innerHTML = '<div class="card" style="max-width:560px;margin:40px auto;padding:40px 32px;text-align:center">' +
        '<div style="font-size:34px;margin-bottom:12px">🚫</div>' +
        '<h2 style="font-size:20px;margin-bottom:8px">账号已被封禁</h2>' +
        '<p class="muted" style="font-size:13px">如对处理结果有疑问，可联系平台管理员申诉。</p></div>';
      return;
    }

    var typeOptions = [
      { v: 'lost', emo: '🔍', t: '我丢了东西', s: '发布寻物信息，等待拾到者认领' },
      { v: 'found', emo: '🎁', t: '我捡到东西', s: '发布招领信息，核实后归还' },
      { v: 'sale', emo: '🏷️', t: '我要卖东西', s: '发布二手商品，校内当面交易' }
    ];

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1>发布信息</h1><p class="sub">发布需登记，提交后由平台审核，通过后才会公开展示</p></div>' +
        '<a class="btn btn-ghost" href="#/my">我发布的信息</a>' +
      '</div>' +

      '<form class="card form-card" id="publishForm" novalidate>' +
        '<div id="formError" class="form-error" hidden></div>' +

        '<div class="field">' +
          '<label>发布类型<i>*</i></label>' +
          '<div class="type-picker" id="typePicker">' +
            typeOptions.map(function (o, i) {
              return '<div class="type-option' + (i === 0 ? ' on' : '') + '" data-type="' + o.v + '">' +
                '<span class="emo">' + o.emo + '</span>' +
                '<b>' + o.t + '</b><small>' + o.s + '</small></div>';
            }).join('') +
          '</div>' +
        '</div>' +

        '<div class="field">' +
          '<label for="pTitle">标题<i>*</i></label>' +
          '<input class="input" id="pTitle" maxlength="40" placeholder="一句话说清是什么物品，例如：丢失一把黑色长柄雨伞">' +
          '<div class="hint">4-40 个字，写得越具体越容易被找到</div>' +
        '</div>' +

        '<div class="field-grid">' +
          '<div class="field">' +
            '<label for="pCategory">物品分类<i>*</i></label>' +
            '<select class="select" id="pCategory" style="width:100%">' +
              '<option value="">请选择分类</option>' +
              S.CATEGORIES.map(function (c) { return '<option value="' + c + '">' + c + '</option>'; }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label for="pCampus">所在校区<i>*</i></label>' +
            '<select class="select" id="pCampus" style="width:100%">' +
              S.CAMPUSES.map(function (c) {
                return '<option value="' + c + '"' + (c === me.campus ? ' selected' : '') + '>' + c + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
        '</div>' +

        '<div class="field-grid">' +
          '<div class="field">' +
            '<label for="pLocation">具体位置</label>' +
            '<input class="input" id="pLocation" maxlength="30" placeholder="例如：图书馆四楼自习区">' +
          '</div>' +
          '<div class="field" id="priceField" hidden>' +
            '<label for="pPrice">出售价格（元）<i>*</i></label>' +
            '<input class="input" id="pPrice" type="number" min="1" max="5000" placeholder="不超过 5000 元">' +
          '</div>' +
          '<div class="field" id="contactField">' +
            '<label for="pContact">联系方式</label>' +
            '<input class="input" id="pContact" value="' + U.esc(me.studentId) + '" maxlength="30" placeholder="手机号 / 微信 / 学号">' +
          '</div>' +
        '</div>' +

        '<div class="field">' +
          '<label for="pDesc">详细描述<i>*</i></label>' +
          '<textarea class="textarea" id="pDesc" maxlength="500" placeholder="物品外观特征、丢失/捡到的时间地点、可核实的细节（例如刻字、贴纸、明显磨损）"></textarea>' +
          '<div class="hint">不少于 10 个字；描述清楚核实特征，有助于快速匹配</div>' +
        '</div>' +

        '<div class="banner info"><span>ℹ️</span><div>' +
          '提交后进入<b>待审核</b>状态，管理员审核通过后才会公开。发布记录、审核结论都会写进流转时间线。</div></div>' +

        '<div class="form-foot">' +
          '<a class="btn btn-ghost" href="#/lost">取消</a>' +
          '<button class="btn btn-primary" type="submit">提交发布</button>' +
        '</div>' +
      '</form>';

    var selectedType = 'lost';
    var picker = root.querySelector('#typePicker');
    var priceField = root.querySelector('#priceField');
    var errorBox = root.querySelector('#formError');

    picker.addEventListener('click', function (e) {
      var opt = e.target.closest('[data-type]');
      if (!opt) return;
      selectedType = opt.getAttribute('data-type');
      picker.querySelectorAll('.type-option').forEach(function (o) { o.classList.remove('on'); });
      opt.classList.add('on');
      priceField.hidden = selectedType !== 'sale';
    });

    root.querySelector('#publishForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var r = S.publish({
        type: selectedType,
        title: root.querySelector('#pTitle').value,
        category: root.querySelector('#pCategory').value,
        campus: root.querySelector('#pCampus').value,
        location: root.querySelector('#pLocation').value,
        price: root.querySelector('#pPrice').value,
        contact: root.querySelector('#pContact').value,
        desc: root.querySelector('#pDesc').value
      });

      if (!r.ok) {
        errorBox.textContent = r.msg;
        errorBox.hidden = false;
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      U.toast('发布成功，等待平台审核', 'ok');
      go('#/my/items');
      rerender();
    });
  }

  /* ---------------- 我的 ---------------- */

  function myPage(root, tab) {
    var me = S.session();
    if (!me) {
      root.innerHTML = loginPrompt('登录后查看个人中心', '我的发布、认领申请、交易订单与举报记录都在这里。');
      return;
    }

    tab = tab || 'items';
    var items = S.items().filter(function (i) { return i.authorId === me.id; });
    var incoming = S.claims().filter(function (c) {
      var it = S.getItem(c.itemId);
      return it && it.authorId === me.id;
    });
    var myClaims = S.myClaims(me.id);
    var orders = S.orders();
    var myOrders = orders.filter(function (o) { return o.buyerId === me.id; });
    var mySales = orders.filter(function (o) { return o.sellerId === me.id; });
    var reports = S.reports().filter(function (r) { return r.reporterId === me.id; });

    var pendingIncoming = incoming.filter(function (c) { return c.status === 'pending'; }).length;

    var tabs = [
      { k: 'items', t: '我发布的', n: items.length },
      { k: 'incoming', t: '收到的认领', n: pendingIncoming > 0 ? pendingIncoming : incoming.length, hot: pendingIncoming > 0 },
      { k: 'claims', t: '我的认领', n: myClaims.length },
      { k: 'orders', t: '我买到的', n: myOrders.length },
      { k: 'sales', t: '我卖出的', n: mySales.length },
      { k: 'reports', t: '我的举报', n: reports.length }
    ];

    var body = '';

    if (tab === 'items') {
      body = items.length ? items.map(function (it) {
        return '<div class="mini-row">' +
          '<span class="thumb-mini" style="background:' + U.thumb(it.category) + '">' + U.emoji(it.category) + '</span>' +
          '<div class="grow">' +
            '<div class="t"><a href="#/item/' + it.id + '">' + U.esc(it.title) + '</a></div>' +
            '<div class="s">' + S.TYPE_LABEL[it.type] + ' · ' + U.esc(it.campus) + ' · ' +
              U.fmtDateTime(it.createdAt) + ' · ' + it.views + ' 次浏览' +
              (it.price != null ? ' · ' + U.money(it.price) : '') + '</div>' +
          '</div>' +
          U.itemBadge(it) +
          '<div class="cell-actions">' +
            '<a class="btn btn-sm btn-ghost" href="#/item/' + it.id + '">查看</a>' +
            (['online', 'claiming'].indexOf(it.status) >= 0
              ? '<button class="btn btn-sm btn-soft" data-act="takedown" data-id="' + it.id + '">下架</button>'
              : '') +
          '</div>' +
        '</div>';
      }).join('') : U.empty('📝', '还没有发布过信息', '点击右上角「发布信息」开始登记');
    }

    if (tab === 'incoming') {
      body = incoming.length ? incoming.map(function (c) {
        var btns = '';
        if (c.status === 'pending') {
          btns = '<div class="cell-actions">' +
            '<button class="btn btn-sm btn-primary" data-act="claim-ok" data-id="' + c.id + '">通过</button>' +
            '<button class="btn btn-sm btn-danger-soft" data-act="claim-no" data-id="' + c.id + '">驳回</button>' +
          '</div>';
        }
        return '<div class="mini-row">' +
          U.avatar(c.applicantName, '#2a5da8') +
          '<div class="grow">' +
            '<div class="t">' + U.esc(c.itemTitle) + '</div>' +
            '<div class="s">申请人 ' + U.esc(c.applicantName) + '（' + U.esc(c.contact) + '）· ' + U.fmtDateTime(c.createdAt) + '</div>' +
            '<div class="s">特征说明：' + U.esc(c.desc) + '</div>' +
          '</div>' +
          U.badge(c.status, S.CLAIM_STATUS[c.status]) + btns +
        '</div>';
      }).join('') : U.empty('📨', '还没有收到认领申请', '有人认领你发布的信息时会出现在这里');
    }

    if (tab === 'claims') {
      body = myClaims.length ? myClaims.map(function (c) {
        return '<div class="mini-row">' +
          '<div class="grow">' +
            '<div class="t"><a href="#/item/' + c.itemId + '">' + U.esc(c.itemTitle) + '</a></div>' +
            '<div class="s">申请时间 ' + U.fmtDateTime(c.createdAt) + ' · 联系方式 ' + U.esc(c.contact) + '</div>' +
            '<div class="s">我的说明：' + U.esc(c.desc) + '</div>' +
          '</div>' +
          U.badge(c.status, S.CLAIM_STATUS[c.status]) +
        '</div>';
      }).join('') : U.empty('🙋', '还没有提交过认领', '在失物招领详情页可以提交认领申请');
    }

    if (tab === 'orders' || tab === 'sales') {
      var list = tab === 'orders' ? myOrders : mySales;
      body = list.length ? list.map(function (o) {
        var acts = '';
        if (tab === 'sales' && o.status === 'pending') {
          acts = '<div class="cell-actions"><button class="btn btn-sm btn-primary" data-act="order-confirm" data-id="' + o.id + '">确认接单</button></div>';
        }
        if (tab === 'orders' && o.status === 'trading') {
          acts = '<div class="cell-actions"><button class="btn btn-sm btn-primary" data-act="order-done" data-id="' + o.id + '">确认完成</button></div>';
        }
        if (o.status === 'pending' || o.status === 'trading') {
          acts += '<div class="cell-actions"><button class="btn btn-sm btn-soft" data-act="order-cancel" data-id="' + o.id + '">取消</button></div>';
        }
        return '<div class="mini-row">' +
          '<div class="grow">' +
            '<div class="t"><a href="#/item/' + o.itemId + '">' + U.esc(o.itemTitle) + '</a></div>' +
            '<div class="s">订单 ' + o.id + ' · ' + U.money(o.price) + ' · ' +
              (tab === 'orders' ? '卖家 ' + U.esc(o.sellerName) : '买家 ' + U.esc(o.buyerName)) + '</div>' +
            '<div class="s">交易地点：' + U.esc(o.place) + ' · 下单 ' + U.fmtDateTime(o.createdAt) + '</div>' +
          '</div>' +
          U.badge(o.status, S.ORDER_STATUS[o.status]) + acts +
        '</div>';
      }).join('') : U.empty('📦', tab === 'orders' ? '还没有购买记录' : '还没有卖出记录', '在二手市场挑选心仪好物，或发布闲置物品');
    }

    if (tab === 'reports') {
      body = reports.length ? reports.map(function (r) {
        return '<div class="mini-row">' +
          '<div class="grow">' +
            '<div class="t">' + U.esc(r.targetName) + '</div>' +
            '<div class="s">' + U.esc(r.reason) + ' · ' + U.fmtDateTime(r.createdAt) +
              (r.handledBy ? ' · 处理人 ' + U.esc(r.handledBy) : '') + '</div>' +
            '<div class="s">' + U.esc(r.detail) + '</div>' +
          '</div>' +
          U.badge(r.status, S.REPORT_STATUS[r.status]) +
        '</div>';
      }).join('') : U.empty('🚨', '没有举报记录', '发现违规内容可以在详情页举报');
    }

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1>我的</h1><p class="sub">' + U.esc(me.name) + ' · ' +
          (me.role === 'admin' ? '平台管理员' : '学号 ' + U.esc(me.studentId)) +
          ' · 账号状态：' + (me.status === 'banned' ? '已封禁' : '正常') + '</p></div>' +
        '<div class="row-gap">' +
          (me.role === 'admin' ? '<a class="btn btn-ghost" href="#/admin">进入后台</a>' : '') +
          '<a class="btn btn-primary" href="#/publish">+ 发布信息</a>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="tabs">' +
          tabs.map(function (t) {
            return '<a href="#/my/' + t.k + '" class="tab-link' + (t.k === tab ? ' on' : '') + '">' +
              t.t + (t.n ? '<span class="n' + (t.hot ? ' hot' : '') + '">' + t.n + '</span>' : '') + '</a>';
          }).join('') +
        '</div>' +
        '<div class="panel">' + body + '</div>' +
      '</div>';

    window.App.onClick = function (el) {
      var act = el.getAttribute('data-act');
      var id = el.getAttribute('data-id');

      if (act === 'claim-ok' || act === 'claim-no') {
        var approve = act === 'claim-ok';
        U.confirm({
          title: approve ? '确认通过该认领申请？' : '确认驳回该认领申请？',
          desc: approve ? '通过后信息将标记为已办结，其余待处理申请会自动驳回。' : '驳回后若没有其他待处理申请，信息会恢复公示。',
          okText: approve ? '通过' : '驳回',
          danger: !approve
        }).then(function (yes) {
          if (!yes) return;
          var r = S.reviewClaim(id, approve, approve ? '特征描述一致，同意归还' : '特征描述不符');
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast(approve ? '已通过认领' : '已驳回申请', 'ok');
          rerender();
        });
      } else if (act === 'order-confirm') {
        var r1 = S.updateOrder(id, 'confirm');
        if (!r1.ok) { U.toast(r1.msg, 'err'); return; }
        U.toast('已确认接单，请与买家约定当面交易', 'ok');
        rerender();
      } else if (act === 'order-done') {
        var r2 = S.updateOrder(id, 'done');
        if (!r2.ok) { U.toast(r2.msg, 'err'); return; }
        U.toast('交易完成，商品已标记为已售出', 'ok');
        rerender();
      } else if (act === 'order-cancel') {
        U.confirm({
          title: '确认取消该订单？',
          desc: '取消后商品会恢复到售状态。',
          okText: '确认取消',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          var r = S.updateOrder(id, 'cancel');
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast('订单已取消', 'ok');
          rerender();
        });
      } else if (act === 'takedown') {
        U.confirm({
          title: '确认下架该信息？',
          desc: '下架后不再出现在列表中，流转记录仍会保留。',
          okText: '确认下架',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          var r = S.takeDown(id, '发布者主动下架');
          if (!r.ok) { U.toast(r.msg, 'err'); return; }
          U.toast('信息已下架', 'ok');
          rerender();
        });
      }
    };
  }

  /* ---------------- 后台审核 ---------------- */

  function adminPage(root, tab) {
    var me = S.session();
    if (!me) {
      root.innerHTML = loginPrompt('登录后进入后台', '后台审核仅对平台管理员开放。');
      return;
    }
    if (me.role !== 'admin') {
      root.innerHTML = '<div class="card" style="max-width:560px;margin:40px auto;padding:40px 32px;text-align:center">' +
        '<div style="font-size:34px;margin-bottom:12px">⛔</div>' +
        '<h2 style="font-size:20px;margin-bottom:8px">无后台访问权限</h2>' +
        '<p class="muted" style="font-size:13px;margin-bottom:20px">当前账号为普通学生账号，后台仅管理员可用。</p>' +
        '<a class="btn btn-ghost" href="#/lost">返回首页</a></div>';
      return;
    }

    tab = tab || 'review';
    var items = S.items();
    var pendingItems = items.filter(function (i) { return i.status === 'pending'; });
    var reports = S.reports();
    var pendingReports = reports.filter(function (r) { return r.status === 'pending'; });
    var users = S.users();

    var tabs = [
      { k: 'review', t: '发布审核', n: pendingItems.length, hot: pendingItems.length > 0 },
      { k: 'reports', t: '举报处理', n: pendingReports.length, hot: pendingReports.length > 0 },
      { k: 'users', t: '用户管理', n: users.length }
    ];

    var body = '';

    if (tab === 'review') {
      body = pendingItems.length
        ? '<div class="table-wrap"><table class="data"><thead><tr>' +
            '<th>信息</th><th>类型</th><th>发布人</th><th>提交时间</th><th>操作</th>' +
          '</tr></thead><tbody>' +
          pendingItems.map(function (it) {
            return '<tr>' +
              '<td><div class="t-title"><a href="#/item/' + it.id + '">' + U.esc(it.title) + '</a></div>' +
                '<div class="t-sub">' + U.esc(it.category) + ' · ' + U.esc(it.campus) + ' · ' + U.esc(it.location) + '</div></td>' +
              '<td>' + S.TYPE_LABEL[it.type] + (it.price != null ? '<div class="t-sub">' + U.money(it.price) + '</div>' : '') + '</td>' +
              '<td>' + U.esc(it.authorName) + '<div class="t-sub">' + U.esc(it.contact) + '</div></td>' +
              '<td class="nowrap">' + U.fmtDateTime(it.createdAt) + '</td>' +
              '<td><div class="cell-actions">' +
                '<button class="btn btn-sm btn-primary" data-act="item-ok" data-id="' + it.id + '">通过</button>' +
                '<button class="btn btn-sm btn-danger-soft" data-act="item-no" data-id="' + it.id + '">驳回</button>' +
              '</div></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
        : U.empty('✅', '没有待审核的发布', '所有提交都已处理完毕');
    }

    if (tab === 'reports') {
      body = reports.length
        ? '<div class="table-wrap"><table class="data"><thead><tr>' +
            '<th>举报对象</th><th>原因 / 说明</th><th>举报人</th><th>状态</th><th>操作</th>' +
          '</tr></thead><tbody>' +
          reports.map(function (r) {
            var acts = '';
            if (r.status === 'pending') {
              acts = '<div class="cell-actions">' +
                (r.targetType === 'item'
                  ? '<button class="btn btn-sm btn-danger-soft" data-act="report-offline" data-id="' + r.id + '">下架内容</button>'
                  : '<button class="btn btn-sm btn-danger-soft" data-act="report-ban" data-id="' + r.id + '">封禁用户</button>') +
                '<button class="btn btn-sm btn-soft" data-act="report-reject" data-id="' + r.id + '">驳回</button>' +
              '</div>';
            } else {
              acts = '<span class="muted" style="font-size:12px">' + U.esc(r.handledBy || '—') +
                (r.handledAt ? '<div class="t-sub">' + U.fmtDateTime(r.handledAt) + '</div>' : '') + '</span>';
            }
            return '<tr>' +
              '<td><div class="t-title">' + U.esc(r.targetName) + '</div>' +
                '<div class="t-sub">' + (r.targetType === 'item' ? '物品信息' : '用户账号') + ' · ' + r.targetId + '</div></td>' +
              '<td>' + U.esc(r.reason) + '<div class="t-sub">' + U.esc(r.detail) + '</div></td>' +
              '<td>' + U.esc(r.reporterName) + '<div class="t-sub">' + U.fmtDateTime(r.createdAt) + '</div></td>' +
              '<td>' + U.badge(r.status, S.REPORT_STATUS[r.status]) + '</td>' +
              '<td>' + acts + '</td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
        : U.empty('🛡️', '没有举报记录', '平台运行良好');
    }

    if (tab === 'users') {
      var orderCount = function (uid) {
        return S.orders().filter(function (o) { return o.buyerId === uid || o.sellerId === uid; }).length;
      };
      body = '<div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>用户</th><th>学号</th><th>校区</th><th>发布 / 订单</th><th>状态</th><th>操作</th>' +
        '</tr></thead><tbody>' +
        users.map(function (u) {
          var cnt = items.filter(function (i) { return i.authorId === u.id; }).length;
          return '<tr>' +
            '<td><div class="row-gap">' + U.avatar(u.name, u.avatar) + '<div class="t-title">' + U.esc(u.name) + '</div>' +
              (u.role === 'admin' ? '<span class="tag">管理员</span>' : '') + '</div></td>' +
            '<td>' + U.esc(u.studentId) + '</td>' +
            '<td>' + U.esc(u.campus) + '</td>' +
            '<td>' + cnt + ' / ' + orderCount(u.id) + '</td>' +
            '<td>' + U.badge(u.status, u.status === 'banned' ? '已封禁' : '正常') + '</td>' +
            '<td>' + (u.role === 'admin'
              ? '<span class="muted" style="font-size:12px">—</span>'
              : '<button class="btn btn-sm ' + (u.status === 'banned' ? 'btn-ghost' : 'btn-danger-soft') +
                '" data-act="user-toggle" data-id="' + u.id + '">' +
                (u.status === 'banned' ? '解除封禁' : '封禁账号') + '</button>') +
            '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>' +
        '<div style="margin-top:18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">' +
          '<span class="muted" style="font-size:12px">封禁后该账号无法发布、认领与下单。</span>' +
          '<button class="btn btn-sm btn-soft" data-act="reset-demo">重置演示数据</button>' +
        '</div>';
    }

    var c = S.counters();

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1>后台审核</h1><p class="sub">发布审核、举报处置、账号管理，所有操作都会记入流转时间线</p></div>' +
        '<div class="row-gap">' +
          '<a class="btn btn-ghost" href="#/stats">数据看板</a>' +
          '<a class="btn btn-ghost" href="#/lost">返回前台</a>' +
        '</div>' +
      '</div>' +

      '<div class="banner ' + (c.pendingItems + c.pendingReports > 0 ? 'warn' : 'info') + '">' +
        '<span>' + (c.pendingItems + c.pendingReports > 0 ? '⚠️' : '✅') + '</span>' +
        '<div>当前待处理：<b>' + c.pendingItems + '</b> 条发布审核、<b>' + c.pendingReports + '</b> 条举报' +
        (c.pendingClaims ? '，另有 <b>' + c.pendingClaims + '</b> 条认领申请等待发布者核实' : '') + '</div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="tabs">' +
          tabs.map(function (t) {
            return '<a href="#/admin/' + t.k + '" class="tab-link' + (t.k === tab ? ' on' : '') + '">' +
              t.t + (t.n ? '<span class="n' + (t.hot ? ' hot' : '') + '">' + t.n + '</span>' : '') + '</a>';
          }).join('') +
        '</div>' +
        '<div class="panel">' + body + '</div>' +
      '</div>';

    window.App.onClick = function (el) {
      var act = el.getAttribute('data-act');
      var id = el.getAttribute('data-id');

      if (act === 'item-ok') {
        var r = S.reviewItem(id, true);
        if (!r.ok) { U.toast(r.msg, 'err'); return; }
        U.toast('审核通过，信息已上架', 'ok');
        rerender();
      } else if (act === 'item-no') {
        U.reasonModal({
          title: '驳回该发布',
          desc: '驳回后信息会下架，发布者可修改后重新提交',
          label: '驳回原因',
          placeholder: '例如：描述信息不足，缺少可核实特征',
          okText: '确认驳回',
          danger: true
        }).then(function (note) {
          if (note === null) return;
          var r2 = S.reviewItem(id, false, note);
          if (!r2.ok) { U.toast(r2.msg, 'err'); return; }
          U.toast('已驳回并下架', 'ok');
          rerender();
        });
      } else if (act === 'report-offline' || act === 'report-ban') {
        var ban = act === 'report-ban';
        U.reasonModal({
          title: ban ? '封禁该用户' : '下架违规内容',
          desc: ban ? '封禁后该账号无法发布、认领和下单。' : '下架后该信息不再公开展示。',
          label: '处理说明',
          placeholder: ban ? '例如：多次辱骂他人，予以封禁' : '例如：描述与实物不符，予以下架',
          okText: ban ? '确认封禁' : '确认下架',
          danger: true
        }).then(function (note) {
          if (note === null) return;
          var r3 = S.handleReport(id, ban ? 'ban' : 'offline', note);
          if (!r3.ok) { U.toast(r3.msg, 'err'); return; }
          U.toast(ban ? '已封禁该用户' : '内容已下架', 'ok');
          rerender();
        });
      } else if (act === 'report-reject') {
        U.reasonModal({
          title: '举报不成立',
          desc: '驳回后举报记录保存为「不成立」，内容维持现状。',
          label: '说明',
          placeholder: '例如：证据不足，未发现违规',
          okText: '确认驳回'
        }).then(function (note) {
          if (note === null) return;
          var r4 = S.handleReport(id, 'reject', note);
          if (!r4.ok) { U.toast(r4.msg, 'err'); return; }
          U.toast('已标记为不成立', 'ok');
          rerender();
        });
      } else if (act === 'user-toggle') {
        var u = S.userById(id);
        var willBan = u.status !== 'banned';
        U.confirm({
          title: willBan ? '确认封禁该账号？' : '确认解除封禁？',
          desc: willBan ? '封禁后该账号将无法发布、认领和下单。' : '解封后账号恢复正常使用权限。',
          okText: willBan ? '确认封禁' : '确认解封',
          danger: willBan
        }).then(function (yes) {
          if (!yes) return;
          var r5 = S.setUserStatus(id, willBan ? 'banned' : 'active');
          if (!r5.ok) { U.toast(r5.msg, 'err'); return; }
          U.toast(willBan ? '账号已封禁' : '账号已解封', 'ok');
          rerender();
        });
      } else if (act === 'reset-demo') {
        U.confirm({
          title: '重置演示数据？',
          desc: '会清空本地所有修改，恢复到初始演示数据。',
          okText: '确认重置',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          S.reset();
          U.toast('演示数据已重置', 'ok');
          go('#/lost');
          rerender();
        });
      }
    };
  }

  /* ---------------- 数据看板 ---------------- */

  function statsPage(root) {
    var me = S.session();
    if (!me || me.role !== 'admin') {
      root.innerHTML = loginPrompt('数据看板仅管理员可见', '使用管理员账号登录后即可查看发布趋势、成交额与认领成功率。');
      return;
    }

    var st = S.stats();
    var maxTrend = Math.max.apply(null, st.trend.map(function (t) { return t.total; }).concat([1]));
    var maxCat = Math.max.apply(null, st.categories.map(function (c) { return c.count; }).concat([1]));

    var ringC = 2 * Math.PI * 54;
    var ringDash = ringC * st.claimRate / 100;

    var funnel = [
      { label: '发布总量', v: st.totalItems, w: 100 },
      { label: '审核通过', v: st.reviewed, w: st.totalItems ? st.reviewed / st.totalItems * 100 : 0 },
      { label: '进入流转', v: st.claimTotal + st.orderTotal, w: 0 },
      { label: '成功办结', v: st.claimApproved + st.orderDone, w: 0 }
    ];
    var flowMax = Math.max(funnel[0].v, 1);
    funnel[2].w = (st.claimTotal + st.orderTotal) / flowMax * 100;
    funnel[3].w = (st.claimApproved + st.orderDone) / flowMax * 100;

    root.innerHTML =
      '<div class="page-head">' +
        '<div><h1>数据看板</h1><p class="sub">发布趋势、成交规模、认领成功率 —— 用数据回答「东西找回来多少、卖出去多少」</p></div>' +
        '<div class="row-gap">' +
          '<a class="btn btn-ghost" href="#/admin">返回后台</a>' +
          '<a class="btn btn-primary" href="#/lost">去前台</a>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="card kpi"><div class="k-label"><span>累计发布</span><span>条</span></div>' +
          '<div class="k-value">' + st.totalItems + '</div>' +
          '<div class="k-foot">其中 <span class="up">' + st.onlineCount + '</span> 条正在流转中</div></div>' +
        '<div class="card kpi"><div class="k-label"><span>认领成功率</span><span>已通过 / 全部申请</span></div>' +
          '<div class="k-value">' + st.claimRate + '<small>%</small></div>' +
          '<div class="k-foot">' + st.claimApproved + ' / ' + st.claimTotal + ' 条认领申请</div></div>' +
        '<div class="card kpi"><div class="k-label"><span>累计成交额</span><span>已完成订单</span></div>' +
          '<div class="k-value">' + U.money(st.salesAmount) + '</div>' +
          '<div class="k-foot">共 <span class="up">' + st.orderDone + '</span> 笔交易完成</div></div>' +
        '<div class="card kpi"><div class="k-label"><span>平均成交周期</span><span>下单 → 完成</span></div>' +
          '<div class="k-value">' + (st.avgCycle === '—' ? '—' : st.avgCycle + '<small>天</small>') + '</div>' +
          '<div class="k-foot">待处理举报 <span class="down">' + st.reportPending + '</span> 条 · 封禁账号 ' + st.bannedUsers + ' 个</div></div>' +
      '</div>' +

      '<div class="chart-grid">' +
        '<div class="card chart-card">' +
          '<div class="chart-head">' +
            '<h3>近 7 日发布趋势</h3>' +
            '<div class="legend"><span><i style="background:#0f6b5e"></i>失物招领</span>' +
              '<span><i style="background:#cfe0da"></i>二手交易</span></div>' +
          '</div>' +
          '<div class="bars">' +
            st.trend.map(function (t) {
              var h1 = t.lostfound / maxTrend * 100;
              var h2 = t.sale / maxTrend * 100;
              return '<div class="bar-col" title="' + t.label + '：失物招领 ' + t.lostfound + ' 条，二手 ' + t.sale + ' 条">' +
                '<div class="bar-stack">' +
                  '<i class="b2" style="height:' + h2 + '%"></i>' +
                  '<i class="b1" style="height:' + h1 + '%"></i>' +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div class="bar-labels">' +
            st.trend.map(function (t) { return '<span>' + t.label + '</span>'; }).join('') +
          '</div>' +
        '</div>' +

        '<div class="card chart-card">' +
          '<div class="chart-head"><h3>认领成功率</h3><span>已通过占全部申请</span></div>' +
          '<div class="ring-wrap">' +
            '<div class="ring">' +
              '<svg width="124" height="124" viewBox="0 0 124 124">' +
                '<circle cx="62" cy="62" r="54" fill="none" stroke="#eef1f2" stroke-width="12"></circle>' +
                '<circle cx="62" cy="62" r="54" fill="none" stroke="#0f6b5e" stroke-width="12" ' +
                  'stroke-linecap="round" stroke-dasharray="' + ringDash + ' ' + ringC + '"></circle>' +
              '</svg>' +
              '<div class="ring-center"><div><b>' + st.claimRate + '%</b><span>认领成功率</span></div></div>' +
            '</div>' +
            '<div class="ring-info">' +
              '认领申请：<b>' + st.claimTotal + '</b> 条<br>' +
              '已通过：<b>' + st.claimApproved + '</b> 条<br>' +
              '已处理：<b>' + st.claimHandled + '</b> 条' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="chart-grid">' +
        '<div class="card chart-card">' +
          '<div class="chart-head"><h3>分类发布分布</h3><span>按物品分类统计</span></div>' +
          (st.categories.length
            ? st.categories.map(function (c, i) {
                return '<div class="dist-row">' +
                  '<div class="dr-head"><b>' + U.esc(c.name) + '</b><span>' + c.count + ' 条</span></div>' +
                  '<div class="track"><i class="' + (i % 2 ? 'alt' : '') + '" style="width:' + (c.count / maxCat * 100) + '%"></i></div>' +
                '</div>';
              }).join('')
            : U.empty('📊', '暂无数据')) +
        '</div>' +

        '<div class="card chart-card">' +
          '<div class="chart-head"><h3>流转漏斗</h3><span>从发布到办结</span></div>' +
          '<div class="funnel">' +
            funnel.map(function (f) {
              return '<div class="funnel-row">' +
                '<span class="fl">' + f.label + '</span>' +
                '<div class="fb"><i style="width:' + Math.max(f.w, 0) + '%"></i></div>' +
                '<span class="fv">' + f.v + '</span>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div class="tips" style="margin-top:16px">' +
            '「进入流转」= 认领申请数 + 订单数；「成功办结」= 认领通过数 + 完成订单数。' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- 登录 ---------------- */

  function loginPage(root) {
    var me = S.session();

    root.innerHTML =
      '<div class="login-wrap">' +
        '<div class="card login-card">' +
          '<h1>' + (me ? '当前已登录' : '登录校园流转') + '</h1>' +
          '<p class="sub">' + (me
            ? '你正以 ' + U.esc(me.name) + ' 的身份浏览，可切换账号体验不同角色。'
            : '使用学号登录后才能发布、认领和交易') + '</p>' +

          '<form id="loginForm">' +
            '<div class="field">' +
              '<label for="lSid">学号 / 管理员账号</label>' +
              '<input class="input" id="lSid" placeholder="例如 2022110101" autocomplete="username">' +
            '</div>' +
            '<div class="field">' +
              '<label for="lPwd">密码</label>' +
              '<input class="input" id="lPwd" type="password" placeholder="演示密码 123456" autocomplete="current-password">' +
            '</div>' +
            '<div id="loginErr" class="form-error" hidden></div>' +
            '<button class="btn btn-primary btn-block" type="submit" style="margin-top:6px">登录</button>' +
          '</form>' +

          (me
            ? '<div class="demo-box">' +
                '<button class="btn btn-ghost btn-block" data-act="logout">退出当前账号</button>' +
              '</div>'
            : '') +

          '<div class="demo-box">' +
            '<div class="dh">一键体验（演示账号，密码均为 123456）</div>' +
            S.demoAccounts().map(function (a) {
              return '<button class="demo-btn" data-act="demo" data-sid="' + U.esc(a.studentId) + '" data-pwd="' + U.esc(a.password) + '">' +
                U.avatar(a.name, a.role === 'admin' ? '#4a3f8f' : '#0f6b5e') +
                '<span class="grow"><span class="t">' + U.esc(a.name) + '</span>' +
                  '<span class="s">' + U.esc(a.label) + ' · ' + U.esc(a.studentId) + '</span></span>' +
                '<span class="muted">→</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>';

    function doLogin(sid, pwd) {
      var r = S.login(sid, pwd);
      if (!r.ok) {
        var err = root.querySelector('#loginErr');
        err.textContent = r.msg;
        err.hidden = false;
        return;
      }
      U.toast('欢迎回来，' + r.data.name, 'ok');
      window.App.refreshUser();
      var next = sessionStorage.getItem('cf.next');
      sessionStorage.removeItem('cf.next');
      go(next || '#/my');
      rerender();
    }

    root.querySelector('#loginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      doLogin(root.querySelector('#lSid').value, root.querySelector('#lPwd').value);
    });

    window.App.onClick = function (el) {
      var act = el.getAttribute('data-act');
      if (act === 'demo') {
        doLogin(el.getAttribute('data-sid'), el.getAttribute('data-pwd'));
      } else if (act === 'logout') {
        S.logout();
        U.toast('已退出登录');
        window.App.refreshUser();
        rerender();
      }
    };
  }

  /* ---------------- 404 ---------------- */

  function notFound(root) {
    root.innerHTML = '<div class="card" style="margin-top:20px">' +
      U.empty('🧭', '页面不存在', '检查一下地址，或者回到首页') +
      '<div style="text-align:center;padding-bottom:30px"><a class="btn btn-primary" href="#/lost">回到首页</a></div>' +
    '</div>';
  }

  window.Pages = {
    lost: function (root) { listPage(root, 'lost'); },
    market: function (root) { listPage(root, 'market'); },
    detail: detailPage,
    publish: publishPage,
    my: myPage,
    admin: adminPage,
    stats: statsPage,
    login: loginPage,
    notFound: notFound
  };
})();

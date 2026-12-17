/* =========================================================
 * ui.js —— 通用 UI 组件与工具（纯 DOM，无依赖）
 * ========================================================= */
(function () {
  'use strict';

  var EMOJI = {
    '证件卡类': '🪪', '电子产品': '💻', '书籍资料': '📚',
    '钥匙门禁': '🔑', '衣物配饰': '🧥', '运动器材': '🚲',
    '生活用品': '🧴', '其他': '📦'
  };

  var GRADIENT = {
    '证件卡类': ['#eaf1fb', '#d8e5f7'],
    '电子产品': ['#eef0f4', '#dfe4ec'],
    '书籍资料': ['#fdf3e3', '#f7e5cd'],
    '钥匙门禁': ['#e8f3f0', '#d7e9e4'],
    '衣物配饰': ['#fbeceb', '#f5dad8'],
    '运动器材': ['#eaf4ec', '#d9e9dd'],
    '生活用品': ['#f0eefb', '#e3dff5'],
    '其他': ['#eef1f2', '#e0e5e8']
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function relTime(iso) {
    if (!iso) return '—';
    var diff = Date.now() - new Date(iso).getTime();
    var min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' 小时前';
    var d = Math.floor(h / 24);
    if (d < 30) return d + ' 天前';
    return fmtDate(iso);
  }

  function money(n) {
    if (n == null) return '—';
    return '¥' + Number(n).toLocaleString('zh-CN');
  }

  function emoji(category) { return EMOJI[category] || '📦'; }

  function thumb(category) {
    var g = GRADIENT[category] || GRADIENT['其他'];
    return 'linear-gradient(135deg,' + g[0] + ',' + g[1] + ')';
  }

  function avatar(name, color, lg) {
    var ch = String(name || '?').slice(0, 1);
    return '<span class="avatar' + (lg ? ' lg' : '') + '" style="background:' +
      (color || '#0f6b5e') + '">' + esc(ch) + '</span>';
  }

  var BADGE_CLASS = {
    pending: 'pending', online: 'online', claiming: 'claiming', done: 'done',
    locked: 'locked', sold: 'sold', offline: 'offline',
    approved: 'approved', rejected: 'rejected',
    trading: 'trading', cancelled: 'cancelled',
    resolved: 'resolved', active: 'active', banned: 'banned'
  };

  function badge(status, text) {
    var cls = BADGE_CLASS[status] || 'done';
    return '<span class="badge ' + cls + '">' + esc(text) + '</span>';
  }

  function itemBadge(item) {
    return badge(item.status, window.Store.statusLabel(item));
  }

  /* ---------- Toast ---------- */
  function toast(msg, type) {
    var root = document.getElementById('toastRoot');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'ok' ? ' ok' : type === 'err' ? ' err' : '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 220);
    }, 2600);
  }

  /* ---------- Modal ---------- */
  function closeModal() {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    var cb = root._onClose;
    root._onClose = null;
    root.innerHTML = '';
    // 统一触发关闭回调，确保 Esc / 遮罩 / 按钮关闭时 Promise 都能 settle
    if (typeof cb === 'function') cb();
  }

  function openModal(opt) {
    var root = document.getElementById('modalRoot');
    root._onClose = opt.onClose || null;
    var actions = opt.actions || [];
    var btns = actions.map(function (a, i) {
      return '<button class="btn ' + (a.cls || 'btn-ghost') + '" data-act="' + i + '">' +
        esc(a.text) + '</button>';
    }).join('');

    root.innerHTML =
      '<div class="modal-overlay" data-overlay="1">' +
        '<div class="modal">' +
          '<div class="modal-head"><h3>' + esc(opt.title || '') + '</h3>' +
            (opt.desc ? '<p>' + esc(opt.desc) + '</p>' : '') +
          '</div>' +
          '<div class="modal-body">' + (opt.body || '') + '</div>' +
          '<div class="modal-foot">' + btns + '</div>' +
        '</div>' +
      '</div>';

    var overlay = root.querySelector('.modal-overlay');
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeModal();
    });

    root.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = actions[Number(b.getAttribute('data-act'))];
        if (act && act.onClick) act.onClick(closeModal, root);
        else closeModal();
      });
    });

    if (opt.onOpen) opt.onOpen(root);

    return root;
  }

  function confirm(opt) {
    return new Promise(function (resolve) {
      openModal({
        title: opt.title,
        desc: opt.desc,
        body: opt.body || '',
        onClose: function () { resolve(false); },
        actions: [
          { text: opt.cancelText || '取消', cls: 'btn-ghost', onClick: function (close) { close(); } },
          {
            text: opt.okText || '确认', cls: opt.danger ? 'btn-danger' : 'btn-primary',
            // 先 resolve 再关闭，避免 onClose 的取消回调覆盖确认结果
            onClick: function (close) { resolve(true); close(); }
          }
        ]
      });
    });
  }

  function reasonModal(opt) {
    return new Promise(function (resolve) {
      var body =
        (opt.body || '') +
        '<div class="field" style="margin-bottom:0">' +
          (opt.label ? '<label>' + esc(opt.label) + '</label>' : '') +
          '<textarea class="textarea" id="reasonInput" placeholder="' +
            esc(opt.placeholder || '填写处理说明（可选）') + '" style="min-height:78px"></textarea>' +
        '</div>';

      openModal({
        title: opt.title,
        desc: opt.desc,
        body: body,
        onClose: function () { resolve(null); },
        actions: [
          { text: '取消', cls: 'btn-ghost', onClick: function (close) { close(); } },
          {
            text: opt.okText || '提交', cls: opt.danger ? 'btn-danger' : 'btn-primary',
            onClick: function (close, root) {
              var val = root.querySelector('#reasonInput').value.trim();
              resolve(val);
              close();
            }
          }
        ]
      });
    });
  }

  function empty(emo, title, text) {
    return '<div class="empty"><div class="emo">' + emo + '</div><b>' + esc(title) + '</b>' +
      (text ? '<p>' + esc(text) + '</p>' : '') + '</div>';
  }

  function debounce(fn, wait) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait || 220);
    };
  }

  window.UI = {
    esc: esc,
    fmtDateTime: fmtDateTime,
    fmtDate: fmtDate,
    relTime: relTime,
    money: money,
    emoji: emoji,
    thumb: thumb,
    avatar: avatar,
    badge: badge,
    itemBadge: itemBadge,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    confirm: confirm,
    reasonModal: reasonModal,
    empty: empty,
    debounce: debounce
  };
})();

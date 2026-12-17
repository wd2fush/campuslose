/* =========================================================
 * app.js —— 路由与外壳
 * ========================================================= */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var nav = document.getElementById('mainNav');
  var S = window.Store;

  var App = {
    onClick: null,
    render: render,
    refreshUser: refreshUser
  };
  window.App = App;

  function parseHash() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    var seg = h.split('?')[0].split('/');
    return { name: seg[0] || 'lost', param: seg[1] || '' };
  }

  function syncNav(name) {
    var key = name === 'item' ? 'lost' : name;
    nav.querySelectorAll('a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === key);
    });
  }

  function refreshUser() {
    var me = S.session();
    var slot = document.getElementById('userSlot');
    if (!slot) return;

    if (me) {
      slot.innerHTML = '<a class="user-chip" href="#/my">' +
        window.UI.avatar(me.name, me.avatar) +
        '<span>' + window.UI.esc(me.name) + '</span>' +
        (me.role === 'admin' ? '<span class="tag">管理员</span>' : '') +
      '</a>';
    } else {
      slot.innerHTML = '<a class="btn btn-ghost btn-sm" href="#/login">登录</a>';
    }

    document.querySelectorAll('[data-admin]').forEach(function (a) {
      a.hidden = !(me && me.role === 'admin');
    });
  }

  function render() {
    var r = parseHash();
    App.onClick = null;

    switch (r.name) {
      case 'lost': window.Pages.lost(app); break;
      case 'market': window.Pages.market(app); break;
      case 'item': window.Pages.detail(app, r.param); break;
      case 'publish': window.Pages.publish(app); break;
      case 'my': window.Pages.my(app, r.param || 'items'); break;
      case 'admin': window.Pages.admin(app, r.param || 'review'); break;
      case 'stats': window.Pages.stats(app); break;
      case 'login': window.Pages.login(app); break;
      default: window.Pages.notFound(app);
    }

    syncNav(r.name);
    refreshUser();
    window.scrollTo(0, 0);
  }

  /* 统一事件代理：页面只注册 data-act */
  app.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    if (typeof App.onClick === 'function') App.onClick(el, e);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') window.UI.closeModal();
  });

  window.addEventListener('hashchange', render);

  render();
})();

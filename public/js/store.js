// Ronaq Digital - services storefront logic (service grid, My List, WhatsApp order).
(function () {
  'use strict';

  var LIST_KEY = 'ronaq_digital_list';
  var servicesById = {};
  var activeCategory = '';
  var searchTerm = '';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Google Analytics: measure what customers actually do. Until now the
  // stores only counted page views — WhatsApp taps and orders were
  // invisible in Analytics. Guarded so the store still works if Analytics
  // is blocked. Never sends names, phone numbers or addresses.
  // The admin page shows how many people came and how many tapped
  // WhatsApp, so each visit (once per browser session) and each tap is
  // also counted on the server. Best-effort only: a failed count never
  // breaks the store. No names, phone numbers or addresses are sent.
  function countOnServer(path, payload) {
    try {
      var body = JSON.stringify(payload || {});
      if (navigator.sendBeacon) {
        navigator.sendBeacon(path, new Blob([body], { type: 'application/json' }));
      } else if (window.fetch) {
        fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
      }
    } catch (err) { /* ignore */ }
  }

  function trackEvent(name, params) {
    try {
      if (typeof gtag === 'function') gtag('event', name, params || {});
    } catch (err) { /* ignore */ }
    if (name === 'whatsapp_click') countOnServer('/api/whatsapp-click', { source: params && params.item_name });
  }

  // One visit per browser session, for the admin page.
  try {
    if (!sessionStorage.getItem('ronaqVisitCounted')) {
      sessionStorage.setItem('ronaqVisitCounted', '1');
      countOnServer('/api/visit', {});
    }
  } catch (err) { /* ignore */ }

  // Every WhatsApp tap on the storefront (service card, page sections,
  // floating button, footer, assistant panel) counts as one customer
  // action, with the service name when it is on a card.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="https://wa.me/"]') : null;
    if (!a) return;
    var name = 'store';
    var panel = a.closest('.ra-panel');
    var card = a.closest('.svc-card');
    if (panel) name = 'assistant';
    else if (card && card.querySelector('.svc-name')) name = card.querySelector('.svc-name').textContent.trim();
    else if (a.textContent) name = a.textContent.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'store';
    trackEvent('whatsapp_click', { item_name: name });
  });

  // ---- My List (stored on the customer's own phone until they send it) ----
  function getList() {
    try {
      var raw = JSON.parse(localStorage.getItem(LIST_KEY) || '[]');
      if (Array.isArray(raw)) return raw;
    } catch (err) { /* ignore */ }
    return [];
  }

  function saveList(list) {
    localStorage.setItem(LIST_KEY, JSON.stringify(list));
    updateListBadge();
  }

  function updateListBadge() {
    var el = document.getElementById('listCount');
    if (el) el.textContent = String(getList().length);
  }

  function addToList(id) {
    var list = getList();
    if (list.indexOf(id) !== -1) { openList(); return; }
    list.push(id);
    saveList(list);
    renderList();
    openList();
  }

  function removeFromList(id) {
    var list = getList().filter(function (x) { return x !== id; });
    saveList(list);
    renderList();
  }

  // ---- Service grid ----
  var grid = document.getElementById('serviceGrid');
  if (grid) loadServices();

  function loadServices() {
    var params = new URLSearchParams();
    if (activeCategory) params.set('category', activeCategory);
    if (searchTerm) params.set('q', searchTerm);
    fetch('/api/services?' + params.toString())
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (data.error) throw new Error(data.error);
        renderChips(data.categories || []);
        renderGrid(data.services || []);
      })
      .catch(function (err) {
        document.getElementById('loadingState').textContent =
          'Could not load services: ' + err.message + ' The store setup may not be finished yet.';
      });
  }

  function renderChips(categories) {
    var wrap = document.getElementById('categoryChips');
    if (!wrap || wrap.dataset.built) return;
    wrap.dataset.built = '1';
    var all = document.createElement('button');
    all.className = 'chip' + (activeCategory === '' ? ' active' : '');
    all.textContent = 'All Services';
    all.addEventListener('click', function () { activeCategory = ''; loadServices(); refreshChips(); });
    wrap.appendChild(all);
    categories.forEach(function (cat) {
      var chip = document.createElement('button');
      chip.className = 'chip';
      chip.textContent = cat.label;
      chip.dataset.cat = cat.slug;
      chip.addEventListener('click', function () { activeCategory = cat.slug; loadServices(); refreshChips(); });
      wrap.appendChild(chip);
    });
  }

  function refreshChips() {
    var wrap = document.getElementById('categoryChips');
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.children, function (chip) {
      var cat = chip.dataset.cat || '';
      chip.classList.toggle('active', cat === activeCategory);
    });
  }

  // Plain WhatsApp link only - no prefilled text. Shown only when the admin
  // left the service's WhatsApp button ON (whatsapp_enabled, default Yes).
  function waButtonHtml(service) {
    if (service.whatsapp_enabled === false) return '';
    return '<a class="btn btn-wa" href="https://wa.me/923372856143" target="_blank" rel="noopener">💬 WhatsApp</a>';
  }

  function renderGrid(services) {
    document.getElementById('loadingState').classList.add('hidden');
    var empty = document.getElementById('emptyState');
    grid.innerHTML = '';
    services.forEach(function (s) { servicesById[s.id] = s; });
    if (services.length === 0) {
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    services.forEach(function (s) {
      var card = document.createElement('div');
      card.className = 'svc-card';
      var includesHtml = (s.includes || []).map(function (it) {
        return '<li>' + escapeHtml(it) + '</li>';
      }).join('');
      card.innerHTML =
        (s.video ? videoHtml(s.video, s.image, 'svc-img') : (s.image ? '<img class="svc-img" src="' + escapeHtml(s.image) + '" alt="' + escapeHtml(s.name) + '">' : '')) +
        '<div class="svc-icon">' + escapeHtml(s.icon || '✦') + '</div>' +
        '<div class="svc-cat">' + escapeHtml(categoryLabel(s.category)) + '</div>' +
        '<div class="svc-name">' + escapeHtml(s.name) + '</div>' +
        '<div class="svc-urdu">' + escapeHtml(s.urdu || '') + '</div>' +
        (includesHtml ? '<ul class="svc-includes">' + includesHtml + '</ul>' : '') +
        (s.best ? '<div class="svc-best"><strong>Best for:</strong> ' + escapeHtml(s.best) + '</div>' : '') +
        stockLabel(s) +
        '<div class="svc-price-note">Price is confirmed on WhatsApp — no price is shown on this page.</div>' +
        '<div class="svc-actions">' +
          '<button class="btn btn-gold" data-add="' + s.id + '">+ Add to List</button>' +
          '<button class="btn btn-red" data-order="' + s.id + '">📝 Order</button>' +
          waButtonHtml(s) +
        '</div>';
      grid.appendChild(card);
    });
    grid.querySelectorAll('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () { addToList(parseInt(btn.dataset.add, 10)); });
    });
    grid.querySelectorAll('[data-order]').forEach(function (btn) {
      btn.addEventListener('click', function () { openOrder(parseInt(btn.dataset.order, 10)); });
    });
  }


  function videoHtml(video, image, cls) {
    var v = String(video || '').trim(); if (!v) return '';
    var m = v.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return '<div class="' + cls + '" style="aspect-ratio:16/9;background:#000"><iframe src="https://www.youtube.com/embed/' + m[1] + '?autoplay=1&mute=1&loop=1&playlist=' + m[1] + '" style="width:100%;height:100%;border:0" allow="autoplay; encrypted-media" allowfullscreen loading="lazy"></iframe></div>';
    if (/^data:video\//.test(v) || /\.(mp4|webm|mov)(\?|$)/i.test(v))
      return '<video class="' + cls + '" src="' + escapeHtml(v) + '" ' + (image ? 'poster="' + escapeHtml(image) + '" ' : '') + 'muted loop playsinline preload="metadata" onmouseover="this.play()" onmouseout="this.pause()" onclick="this.paused?this.play():this.pause()" style="width:100%;aspect-ratio:16/9;object-fit:cover;background:#000;display:block"></video>';
    return '<div style="padding:8px"><a class="btn btn-ghost btn-small" href="' + escapeHtml(v) + '" target="_blank" rel="noopener">▶ Watch video</a></div>';
  }
  function stockLabel(s) {
    if (s.stock === undefined || s.stock === null) return '';
    if (s.stock <= 0) return '<div class="card-stock out">Out of stock</div>';
    if (s.stock <= 2) return '<div class="card-stock low">Only ' + s.stock + ' left!</div>';
    return '<div class="card-stock">In stock: ' + s.stock + '</div>';
  }

  function categoryLabel(slug) {
    var labels = { video: 'Video Editing', design: 'Design', setup: 'Account Setup', social: 'Social Media', extra: 'More Services' };
    return labels[slug] || slug;
  }

  var searchBox = document.getElementById('searchBox');
  if (searchBox) {
    var timer = null;
    searchBox.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        searchTerm = searchBox.value.trim();
        loadServices();
      }, 300);
    });
  }

  // Fiverr-style example searches: tap a hint to search that service.
  var hints = document.getElementById('searchHints');
  if (hints) hints.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-q]');
    if (!btn) return;
    searchTerm = btn.dataset.q;
    if (searchBox) searchBox.value = btn.dataset.q;
    loadServices();
  });

  // ---- My List drawer ----
  var drawer = document.getElementById('listDrawer');
  function openList() {
    renderList();
    if (drawer) drawer.classList.add('open');
  }
  function closeList() {
    if (drawer) drawer.classList.remove('open');
  }

  function renderList() {
    var wrap = document.getElementById('listItems');
    var empty = document.getElementById('listEmpty');
    if (!wrap) return;
    var list = getList();
    wrap.innerHTML = '';
    empty.classList.toggle('hidden', list.length > 0);
    list.forEach(function (id) {
      var s = servicesById[id];
      var row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML =
        '<span>' + escapeHtml(s ? s.name : ('Service #' + id)) + '</span>' +
        '<button class="btn btn-ghost btn-small" data-remove="' + id + '">Remove</button>';
      wrap.appendChild(row);
    });
    wrap.querySelectorAll('[data-remove]').forEach(function (btn) {
      btn.addEventListener('click', function () { removeFromList(parseInt(btn.dataset.remove, 10)); });
    });
  }

  function listSummary() {
    var lines = ['Ronaq Digital - My Services', ''];
    getList().forEach(function (id) {
      var s = servicesById[id];
      lines.push('- ' + (s ? s.name : ('Service #' + id)));
    });
    lines.push('', 'Please confirm price and details on WhatsApp.');
    return lines.join('\n');
  }

  document.getElementById('myListLink').addEventListener('click', function (e) {
    e.preventDefault();
    openList();
  });
  var bottomList = document.getElementById('bottomListLink');
  if (bottomList) {
    bottomList.addEventListener('click', function (e) {
      e.preventDefault();
      openList();
    });
  }
  document.getElementById('listClose').addEventListener('click', closeList);
  if (drawer) {
    drawer.addEventListener('click', function (e) { if (e.target === drawer) closeList(); });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeList(); });

  document.getElementById('copyListBtn').addEventListener('click', function () {
    var okEl = document.getElementById('copyListOk');
    var text = listSummary();
    function done() { if (okEl) okEl.textContent = 'Copied! Now open WhatsApp and paste it in the chat.'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        if (okEl) okEl.textContent = 'Copy did not work on this browser - please type the service names in WhatsApp instead.';
      });
    } else if (okEl) {
      okEl.textContent = 'Copy is not supported on this browser - please type the service names in WhatsApp instead.';
    }
  });

  // ---- Order form: the order is saved on the store and lands in the ----
  // ---- admin panel's Orders tab (payment = advance JazzCash/Easypaisa). ----
  var orderDrawer = document.getElementById('orderDrawer');
  var orderForm = document.getElementById('orderForm');
  var orderServiceId = null;

  function openOrder(id) {
    var s = servicesById[id];
    if (!s || !orderDrawer || !orderForm) return;
    orderServiceId = id;
    document.getElementById('orderServiceName').textContent = s.name;
    var okEl = document.getElementById('orderOk');
    var errEl = document.getElementById('orderError');
    okEl.classList.add('hidden');
    okEl.textContent = '';
    errEl.classList.add('hidden');
    errEl.textContent = '';
    orderForm.classList.remove('hidden');
    orderDrawer.classList.add('open');
  }
  function closeOrder() { if (orderDrawer) orderDrawer.classList.remove('open'); }

  var orderClose = document.getElementById('orderClose');
  if (orderClose) orderClose.addEventListener('click', closeOrder);
  if (orderDrawer) {
    orderDrawer.addEventListener('click', function (e) { if (e.target === orderDrawer) closeOrder(); });
  }

  if (orderForm) orderForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var errEl = document.getElementById('orderError');
    var okEl = document.getElementById('orderOk');
    errEl.classList.add('hidden');
    errEl.textContent = '';
    okEl.classList.add('hidden');
    okEl.textContent = '';
    var pay = document.querySelector('input[name="orderPay"]:checked');
    var payload = {
      service_id: orderServiceId,
      name: document.getElementById('orderName').value.trim(),
      phone: document.getElementById('orderPhone').value.trim(),
      email: (document.getElementById('orderEmail')||{}).value ? document.getElementById('orderEmail').value.trim() : '',
      details: document.getElementById('orderDetails').value.trim(),
      coupon: (document.getElementById('orderCoupon')||{}).value ? document.getElementById('orderCoupon').value.trim() : '',
      payment_method: pay ? pay.value : '',
    };
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || 'Request failed.');
          return data;
        });
      })
      .then(function (data) {
        orderForm.classList.add('hidden');
        okEl.innerHTML = 'Order received! <strong>' + escapeHtml(data.order_number) + '</strong>' +
          '<br>Price and advance payment (' + escapeHtml(data.payment_method) + ') will be confirmed on WhatsApp.';
        okEl.classList.remove('hidden');
        // Digital has no prices on the page, so an order is a lead, not a
        // purchase with a value — Analytics counts it all the same.
        var svc = servicesById[orderServiceId];
        trackEvent('generate_lead', {
          transaction_id: data.order_number,
          item_name: svc ? svc.name : 'service',
        });
      })
      .catch(function (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      });
  });

  // ---- Contact admin: leave a message (saved to admin Messages) ----
  var contactForm = document.getElementById('contactForm');
  if (contactForm) {
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var errEl = document.getElementById('contactError');
      var okEl = document.getElementById('contactOk');
      errEl.classList.add('hidden');
      okEl.classList.add('hidden');
      fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('contactName').value,
          phone: document.getElementById('contactPhone').value,
          message: document.getElementById('contactMessage').value,
        }),
      })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          if (data.error) { errEl.textContent = data.error; errEl.classList.remove('hidden'); return; }
          okEl.textContent = data.message || 'Message sent.';
          okEl.classList.remove('hidden');
          e.target.reset();
        })
        .catch(function () {
          errEl.textContent = 'Could not send the message. Please try again.';
          errEl.classList.remove('hidden');
        });
    });
  }

  // ---- Track your order (order number + phone) ----
  var trackForm = document.getElementById('trackForm');
  if (trackForm) trackForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var out = document.getElementById('trackResult');
    out.textContent = 'Searching...';
    var num = document.getElementById('trackNumber').value.trim();
    var ph = document.getElementById('trackPhone').value.trim();
    fetch('/api/orders/track?number=' + encodeURIComponent(num) + '&phone=' + encodeURIComponent(ph))
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || 'Request failed.');
          return data;
        });
      })
      .then(function (data) {
        var o = data.order;
        out.innerHTML = '<strong>' + escapeHtml(o.order_number) + '</strong> — ' + escapeHtml(o.service_name) +
          '<br>Status: <strong>' + escapeHtml(o.status) + '</strong> • Payment: <strong>' +
          escapeHtml(o.payment_status) + '</strong> (' + escapeHtml(o.payment_method) + ')';
      })
      .catch(function (err) { out.textContent = err.message; });
  });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeOrder(); });

  updateListBadge();
})();

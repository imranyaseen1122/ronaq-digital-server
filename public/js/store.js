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
        (s.image ? '<img class="svc-img" src="' + escapeHtml(s.image) + '" alt="' + escapeHtml(s.name) + '">' : '') +
        '<div class="svc-icon">' + escapeHtml(s.icon || '✦') + '</div>' +
        '<div class="svc-cat">' + escapeHtml(categoryLabel(s.category)) + '</div>' +
        '<div class="svc-name">' + escapeHtml(s.name) + '</div>' +
        '<div class="svc-urdu">' + escapeHtml(s.urdu || '') + '</div>' +
        (includesHtml ? '<ul class="svc-includes">' + includesHtml + '</ul>' : '') +
        (s.best ? '<div class="svc-best"><strong>Best for:</strong> ' + escapeHtml(s.best) + '</div>' : '') +
        '<div class="svc-price-note">Price WhatsApp par confirm hogi — page par koi price nahi likhi.</div>' +
        '<div class="svc-actions">' +
          '<button class="btn btn-gold" data-add="' + s.id + '">+ Add to List</button>' +
          waButtonHtml(s) +
        '</div>';
      grid.appendChild(card);
    });
    grid.querySelectorAll('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () { addToList(parseInt(btn.dataset.add, 10)); });
    });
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

  updateListBadge();
})();

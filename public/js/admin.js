// Ronaq Digital - admin panel logic (login, 2FA, services, settings).
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function show(el) { if (el) el.classList.remove('hidden'); }
  function hide(el) { if (el) el.classList.add('hidden'); }

  function showError(el, message) {
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
  }
  function hideError(el) {
    if (!el) return;
    el.classList.add('hidden');
    el.textContent = '';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function handleResponse(res) {
    return res.json().then(function (data) {
      if (!res.ok) throw new Error(data.error || 'Request failed.');
      return data;
    });
  }

  var categories = [];

  // ---- Initial state ----
  fetch('/api/admin/status')
    .then(handleResponse)
    .then(function (data) {
      if (data.logged_in) {
        showDashboard();
        return;
      }
      if (!data.has_admin) {
        show($('setupCard'));
      } else {
        show($('loginCard'));
      }
    })
    .catch(function (err) {
      showError($('fatalError'), err.message);
    });

  // ---- Create the first admin (only when no admin exists) ----
  $('setupForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('setupError'));
    fetch('/api/admin/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('setupUser').value, password: $('setupPass').value }),
    })
      .then(handleResponse)
      .then(function () {
        hide($('setupCard'));
        startTotpSetup();
      })
      .catch(function (err) { showError($('setupError'), err.message); });
  });

  // ---- Login ----
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('loginError'));
    fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('loginUser').value, password: $('loginPass').value }),
    })
      .then(handleResponse)
      .then(function (data) {
        if (data.need_totp) {
          hide($('loginCard'));
          show($('totpCard'));
          $('totpCode').focus();
          return;
        }
        hide($('loginCard'));
        if (data.totp_setup_required) startTotpSetup();
        else showDashboard();
      })
      .catch(function (err) { showError($('loginError'), err.message); });
  });

  // ---- TOTP verification (login with 2FA on) ----
  $('totpForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('totpError'));
    fetch('/api/admin/totp-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: $('totpCode').value }),
    })
      .then(handleResponse)
      .then(function () {
        hide($('totpCard'));
        showDashboard();
      })
      .catch(function (err) { showError($('totpError'), err.message); });
  });

  // ---- TOTP setup (first login, or right after creating the admin) ----
  function startTotpSetup() {
    fetch('/api/admin/totp-setup')
      .then(handleResponse)
      .then(function (data) {
        $('totpQr').src = data.qr;
        $('totpKey').textContent = data.manual_key;
        show($('totpSetupCard'));
      })
      .catch(function (err) { showError($('fatalError'), err.message); });
  }

  $('totpEnableForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('totpSetupError'));
    fetch('/api/admin/totp-enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: $('totpEnableCode').value }),
    })
      .then(handleResponse)
      .then(function () {
        hide($('totpSetupCard'));
        showDashboard();
      })
      .catch(function (err) { showError($('totpSetupError'), err.message); });
  });

  // Skipping 2FA is allowed for now; the login already worked and the session
  // is valid. The panel will offer the QR setup again on the next login.
  $('totpSkipBtn').addEventListener('click', function () {
    hide($('totpSetupCard'));
    showDashboard();
  });

  // ---- Tabs ----
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      ['orders', 'services', 'settings', 'messages', 'users'].forEach(function (name) {
        var pane = $('tab-' + name);
        if (pane) pane.classList.toggle('hidden', name !== tab.dataset.tab);
      });
      if (tab.dataset.tab === 'orders') loadOrders();
      if (tab.dataset.tab === 'messages') loadMessages();
    });
  });

  // ---- Dashboard ----
  function showDashboard() {
    show($('dashboard'));
    show($('logoutLink'));
    loadOrders();
    loadStats();
    startAutoRefresh();
    loadServices();
    loadSettings();
  }

  document.getElementById('refreshData').addEventListener('click', function () {
    loadStats();
    loadOrders();
  });

  // ---- Stats: how many people came, how many tapped WhatsApp ----
  function loadStats() {
    fetch('/api/admin/stats')
      .then(handleResponse)
      .then(function (data) {
        $('statVisitors').textContent = String(data.visitors || 0);
        $('statWhatsapp').textContent = String(data.whatsapp_clicks || 0);
      })
      .catch(function () { /* stats are best-effort */ });
  }

  // Keep ALL the data fresh while the admin page stays open: every
  // 30 seconds re-fetch the numbers and, when the Orders tab is showing,
  // the orders list too. The orders refresh is skipped while he is
  // editing a row (a dropdown focused), so an unsaved change is never
  // wiped. Silent: a failed background refresh never pops an alert.
  // Guarded so repeated logins never stack timers.
  var statsTimer = null;
  function startAutoRefresh() {
    if (statsTimer) return;
    statsTimer = setInterval(function () {
      loadStats();
      var tab = document.getElementById('tab-orders');
      var ae = document.activeElement;
      if (tab && !tab.classList.contains('hidden') && !(ae && tab.contains(ae))) loadOrders(true);
    }, 30000);
  }

  // ---- Orders (placed on the store - customer, service, payment, status) ----
  function formatDate(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function loadOrders(silent) {
    var status = $('orderFilter').value;
    var url = '/api/admin/orders' + (status ? '?status=' + encodeURIComponent(status) : '');
    fetch(url)
      .then(handleResponse)
      .then(function (data) {
        var body = $('ordersBody');
        body.innerHTML = '';
        $('ordersEmpty').classList.toggle('hidden', data.orders.length > 0);
        data.orders.forEach(function (o) {
          var tr = document.createElement('tr');
          tr.innerHTML =
            '<td><strong>' + escapeHtml(o.order_number) + '</strong><br><small>' + escapeHtml(formatDate(o.created_at)) + '</small></td>' +
            '<td>' + escapeHtml(o.customer_name) + '<br>' + escapeHtml(o.phone) +
              (o.details ? '<br><small>' + escapeHtml(o.details) + '</small>' : '') + '</td>' +
            '<td>' + escapeHtml(o.service_name) + '</td>' +
            '<td>' + escapeHtml(o.payment_method) + '<br>' +
              '<select class="inline" data-pay="' + o.id + '">' +
                ['Unpaid', 'Advance Paid', 'Paid', 'Refunded'].map(function (s) {
                  return '<option' + (s === o.payment_status ? ' selected' : '') + '>' + s + '</option>';
                }).join('') +
              '</select></td>' +
            '<td><span class="badge ' + escapeHtml(o.status) + '">' + escapeHtml(o.status) + '</span><br>' +
              '<select class="inline" data-status="' + o.id + '" style="margin-top:6px">' +
                ['Pending', 'Confirmed', 'In Progress', 'Delivered', 'Cancelled'].map(function (s) {
                  return '<option' + (s === o.status ? ' selected' : '') + '>' + s + '</option>';
                }).join('') +
              '</select></td>' +
            '<td><button class="btn btn-ghost btn-small" data-save-order="' + o.id + '">Save</button> ' +
              '<button class="btn btn-ghost btn-small" data-del-order="' + o.id + '" data-num="' + escapeHtml(o.order_number) + '">Delete</button></td>';
          body.appendChild(tr);
        });
        body.querySelectorAll('[data-save-order]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var id = btn.dataset.saveOrder;
            var statusSel = body.querySelector('[data-status="' + id + '"]');
            var paySel = body.querySelector('[data-pay="' + id + '"]');
            fetch('/api/admin/orders/' + id, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: statusSel.value, payment_status: paySel.value }),
            })
              .then(handleResponse)
              .then(loadOrders)
              .catch(function (err) { alert(err.message); });
          });
        });
        body.querySelectorAll('[data-del-order]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (!confirm('Delete this order?\n\n' + btn.dataset.num)) return;
            fetch('/api/admin/orders/' + btn.dataset.delOrder, { method: 'DELETE' })
              .then(handleResponse)
              .then(loadOrders)
              .catch(function (err) { alert(err.message); });
          });
        });
      })
      .catch(function (err) { if (!silent) showError($('fatalError'), err.message); });
  }

  $('orderFilter').addEventListener('change', loadOrders);

  // ---- Services ----
  function loadServices() {
    fetch('/api/admin/services')
      .then(handleResponse)
      .then(function (data) {
        categories = data.categories || [];
        renderServices(data.services || []);
        var select = $('sfCategory');
        select.innerHTML = categories.map(function (c) {
          return '<option value="' + escapeHtml(c.slug) + '">' + escapeHtml(c.label) + '</option>';
        }).join('');
      })
      .catch(function (err) { showError($('fatalError'), err.message); });
  }

  function categoryLabel(slug) {
    var found = categories.filter(function (c) { return c.slug === slug; })[0];
    return found ? found.label : slug;
  }

  function renderServices(services) {
    var body = $('servicesBody');
    body.innerHTML = services.map(function (s) {
      return '<tr>' +
        '<td>' + escapeHtml(s.name) + '</td>' +
        '<td>' + escapeHtml(categoryLabel(s.category)) + '</td>' +
        '<td>' + (s.stock === undefined || s.stock === null ? '' : s.stock) + '</td>' +
        '<td>' + (s.whatsapp_enabled ? 'Yes' : 'No') + '</td>' +
        '<td>' + (s.active ? 'Yes' : 'No') + '</td>' +
        '<td>' +
          '<button class="btn btn-ghost btn-small" data-edit="' + s.id + '">Edit</button> ' +
          '<button class="btn btn-ghost btn-small" data-del="' + s.id + '" data-name="' + escapeHtml(s.name) + '">Delete</button>' +
        '</td>' +
      '</tr>';
    }).join('');
    body.querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () { editService(parseInt(btn.dataset.edit, 10)); });
    });
    body.querySelectorAll('[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!confirm('Delete this service?\n\n' + btn.dataset.name)) return;
        fetch('/api/admin/services/' + btn.dataset.del, { method: 'DELETE' })
          .then(handleResponse)
          .then(loadServices)
          .catch(function (err) { showError($('fatalError'), err.message); });
      });
    });
  }

  function editService(id) {
    fetch('/api/admin/services')
      .then(handleResponse)
      .then(function (data) {
        var s = (data.services || []).filter(function (x) { return x.id === id; })[0];
        if (!s) return;
        openServiceForm('Edit Service', s);
      })
      .catch(function (err) { showError($('fatalError'), err.message); });
  }

  // "Add image" button: pick a photo from the phone/gallery, shrink it in the
  // browser (max 900px, JPEG) and store it with the service. Vercel has no
  // persistent disk, so the photo travels as a data URL in the image field.
  function bindImagePicker(btnId, fileId, inputId, previewId) {
    var btn = $(btnId);
    var file = $(fileId);
    var input = $(inputId);
    var preview = $(previewId);
    if (!btn || !file || !input) return;
    btn.addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type)) { alert('Please choose an image file.'); return; }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var max = 900, w = img.width, h = img.height;
          if (w > max || h > max) { var s = Math.min(max / w, max / h); w = Math.round(w * s); h = Math.round(h * s); }
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          var dataUrl = c.toDataURL('image/jpeg', 0.8);
          input.value = dataUrl;
          if (preview) { preview.src = dataUrl; show(preview); }
        };
        img.onerror = function () { alert('Could not read that image. Try another photo.'); };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(f);
    });
  }

  function showImagePreview(inputId, previewId) {
    var input = $(inputId);
    var preview = $(previewId);
    if (!input || !preview) return;
    var v = (input.value || '').trim();
    if (v) { preview.src = v; show(preview); }
    else { preview.removeAttribute('src'); hide(preview); }
  }

  bindImagePicker('sfImageBtn', 'sfImageFile', 'sfImage', 'sfImagePreview');
  var removeBtn = document.getElementById('sfImageRemove');
  if (removeBtn) removeBtn.addEventListener('click', function () {
    document.getElementById('sfImage').value = '';
    var prev = document.getElementById('sfImagePreview');
    prev.removeAttribute('src'); prev.classList.add('hidden');
  });

  function openServiceForm(title, s) {
    $('serviceFormTitle').textContent = title;
    $('sfId').value = s ? s.id : '';
    $('sfName').value = s ? s.name : '';
    $('sfUrdu').value = s ? (s.urdu || '') : '';
    $('sfCategory').value = s ? s.category : (categories[0] ? categories[0].slug : '');
    $('sfIcon').value = s ? (s.icon || '') : '';
    $('sfImage').value = s ? (s.image || '') : '';
    showImagePreview('sfImage', 'sfImagePreview');
    if (window.setItemVideo) window.setItemVideo(s ? (s.video || '') : '');
    $('sfIncludes').value = s && Array.isArray(s.includes) ? s.includes.join('\n') : '';
    $('sfBest').value = s ? (s.best || '') : '';
    $('sfStock').value = s && s.stock !== undefined && s.stock !== null ? s.stock : 5;
    document.querySelector('input[name="sfWa"][value="' + (s && s.whatsapp_enabled === false ? 'no' : 'yes') + '"]').checked = true;
    $('sfActive').checked = s ? s.active !== false : true;
    hideError($('serviceFormError'));
    show($('serviceFormWrap'));
    $('sfName').focus();
  }

  $('addServiceBtn').addEventListener('click', function () { openServiceForm('Add Service', null); });
  $('serviceFormCancel').addEventListener('click', function () {
    hide($('serviceFormWrap'));
    $('serviceForm').reset();
  });

  $('serviceForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('serviceFormError'));
    var id = $('sfId').value;
    var waYes = document.querySelector('input[name="sfWa"]:checked');
    var payload = {
      name: $('sfName').value,
      urdu: $('sfUrdu').value,
      category: $('sfCategory').value,
      icon: $('sfIcon').value,
      image: $('sfImage').value,
      video: window.getItemVideo ? window.getItemVideo() : '',
      includes: $('sfIncludes').value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean),
      best: $('sfBest').value,
      stock: $('sfStock').value,
      whatsapp_enabled: waYes ? waYes.value === 'yes' : true,
      active: $('sfActive').checked,
    };
    fetch('/api/admin/services' + (id ? '/' + id : ''), {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(handleResponse)
      .then(function () {
        hide($('serviceFormWrap'));
        $('serviceForm').reset();
        loadServices();
      })
      .catch(function (err) { showError($('serviceFormError'), err.message); });
  });

  // ---- Settings ----
  function loadSettings() {
    fetch('/api/admin/settings')
      .then(handleResponse)
      .then(function (data) {
        $('setJazz').value = data.settings.jazzcash_instructions || '';
        $('setEasy').value = data.settings.easypaisa_instructions || '';
      })
      .catch(function (err) { showError($('fatalError'), err.message); });
  }

  $('settingsForm').addEventListener('submit', function (e) {
    e.preventDefault();
    hideError($('settingsError'));
    hide($('settingsOk'));
    fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          jazzcash_instructions: $('setJazz').value,
          easypaisa_instructions: $('setEasy').value,
        },
      }),
    })
      .then(handleResponse)
      .then(function () {
        var ok = $('settingsOk');
        ok.textContent = 'Settings saved.';
        ok.classList.remove('hidden');
      })
      .catch(function (err) { showError($('settingsError'), err.message); });
  });

  // ---- Seed data (fills a fresh database from the admin panel) ----
  $('seedBtn').addEventListener('click', function () {
    if (!confirm('Load the 14 services into the database? Existing services are updated, never duplicated.')) return;
    var btn = $('seedBtn');
    btn.disabled = true;
    hideError($('seedError'));
    hide($('seedOk'));
    fetch('/api/admin/seed', { method: 'POST' })
      .then(handleResponse)
      .then(function (data) {
        var ok = $('seedOk');
        ok.textContent = 'Done. Services in database: ' + data.services + '.';
        ok.classList.remove('hidden');
        loadServices();
      })
      .catch(function (err) { showError($('seedError'), err.message); })
      .finally(function () { btn.disabled = false; });
  });

  // ---- Log out ----
  $('logoutLink').addEventListener('click', function (e) {
    e.preventDefault();
    fetch('/api/admin/logout', { method: 'POST' })
      .then(function () { window.location.reload(); })
      .catch(function () { window.location.reload(); });
  });

  // ---- Messages (Contact Admin form + Ronaq Assistant) ----
  function loadMessages() {
    fetch('/api/admin/messages')
      .then(handleResponse)
      .then(function (data) {
        var body = document.getElementById('messagesBody');
        body.innerHTML = '';
        document.getElementById('messagesEmpty').classList.toggle('hidden', data.messages.length > 0);
        data.messages.forEach(function (m) {
          var waNum = String(m.phone || '').replace(/[^0-9]/g, '');
          if (waNum.charAt(0) === '0') waNum = '92' + waNum.slice(1);
          var tr = document.createElement('tr');
          tr.innerHTML =
            '<td>' + escapeHtml(m.name) + (m.is_read ? '' : ' <strong>(new)</strong>') + (m.replied ? ' <strong>✓ replied</strong>' : '') + '</td>' +
            '<td>' + escapeHtml(m.phone || '—') + '</td>' +
            '<td>' + escapeHtml(m.message) + '</td>' +
            '<td>' + formatDate(m.created_at) + '</td>' +
            '<td style="white-space:nowrap">' +
            (waNum.length >= 10 ? '<a class="btn btn-ghost btn-small" href="https://wa.me/' + waNum + '" target="_blank" rel="noopener">💬 Reply</a> ' : '') +
            (m.is_read ? '' : '<button class="btn btn-ghost btn-small" data-read="' + m.id + '">Mark read</button> ') +
            '<button class="btn btn-ghost btn-small" data-replied="' + m.id + '" data-val="' + (m.replied ? '0' : '1') + '">' + (m.replied ? 'Undo replied' : 'Mark replied') + '</button> ' +
            '<button class="btn btn-ghost btn-small" data-del-message="' + m.id + '">Delete</button></td>';
          body.appendChild(tr);
        });
        body.querySelectorAll('[data-del-message]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (!confirm('Delete this message?')) return;
            fetch('/api/admin/messages/' + btn.dataset.delMessage, { method: 'DELETE' })
              .then(handleResponse).then(loadMessages)
              .catch(function (err) { alert(err.message); });
          });
        });
        body.querySelectorAll('[data-read]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            fetch('/api/admin/messages/' + btn.dataset.read + '/read', { method: 'PUT' })
              .then(handleResponse).then(loadMessages)
              .catch(function (err) { alert(err.message); });
          });
        });
        body.querySelectorAll('[data-replied]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            fetch('/api/admin/messages/' + btn.dataset.replied + '/replied', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ replied: btn.dataset.val === '1' }),
            }).then(handleResponse).then(loadMessages)
              .catch(function (err) { alert(err.message); });
          });
        });
      })
      .catch(function (err) { alert(err.message); });
  }
})();

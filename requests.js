window.CDAL_REQUESTS_CONFIG={"apiUrl":"https://cdal-feature-requests.cdmw-workbench.workers.dev","author":"Ratrider","mods":[{"key":"cdal","kind":"platform","name":"CDAL","nexus":"","url":"https://github.com/cdal-dev/CDAL","url_label":"GitHub"},{"key":"bsx","kind":"platform","name":"BSX","nexus":"","url":"https://github.com/cdal-dev/CDAL/tree/main/bsx","url_label":"GitHub"},{"key":"crimson-fastload","kind":"mod","name":"Crimson FastLoad","nexus":"https://www.nexusmods.com/crimsondesert/mods/3768","url":"","url_label":""},{"key":"crimson-frame","kind":"mod","name":"Crimson Frame","nexus":"https://www.nexusmods.com/crimsondesert/mods/4879","url":"","url_label":""},{"key":"custom-mounts-framework","kind":"mod","name":"Custom Mounts Framework","nexus":"https://www.nexusmods.com/crimsondesert/mods/4880","url":"","url_label":""},{"key":"havok-physics-ragdoll-blood","kind":"mod","name":"Havok Physics - Ragdoll - Destruction and Blood Control","nexus":"https://www.nexusmods.com/crimsondesert/mods/4799","url":"","url_label":""}],"turnstileSitekey":"0x4AAAAAAGszJqzMydnNy2IX"};
(function () {
  "use strict";

  var CFG = window.CDAL_REQUESTS_CONFIG || { apiUrl: "", author: "Ratrider", mods: [], turnstileSitekey: "" };
  var MODS = Array.isArray(CFG.mods) ? CFG.mods : [];
  var MOD_MAP = {};
  MODS.forEach(function (m) { MOD_MAP[m.key] = m; });

  var SESSION_KEY = "cdal-fr-admin-token-session";
  var LOCAL_KEY = "cdal-fr-admin-token-local";

  var appEl = document.getElementById("fr-app");
  if (!appEl) return;

  var q = new URLSearchParams(window.location.search || "");
  var initialMod = q.get("mod") || "";
  if (!MOD_MAP[initialMod]) initialMod = "all";

  var state = {
    modFilter: initialMod,
    statusFilter: "all",
    sortBy: "votes",
    search: "",
    loading: true,
    loadError: "",
    requests: [],
    votedIds: {},
    banner: "",
    adminMode: q.has("admin"),
    adminToken: readStoredToken(),
    adminTab: "pending",
    adminLoading: false,
    adminError: "",
    adminRequests: [],
    adminCounts: { pending: 0, accepted: 0, planned: 0, shipped: 0, declined: 0 },
    modalOpen: false,
    submitting: false,
    submitError: "",
    turnstileToken: "",
    turnstileWidgetId: null
  };

  function readStoredToken() {
    try {
      var s = sessionStorage.getItem(SESSION_KEY);
      if (s) return s;
      var l = localStorage.getItem(LOCAL_KEY);
      return l || "";
    } catch (_) {
      return "";
    }
  }

  function saveStoredToken(token, remember) {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LOCAL_KEY);
      if (!token) return;
      if (remember) localStorage.setItem(LOCAL_KEY, token);
      else sessionStorage.setItem(SESSION_KEY, token);
    } catch (_) {}
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function activeTheme() {
    var root = document.documentElement;
    var t = root.getAttribute("data-theme");
    if (t === "light" || t === "dark") return t;
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    return "light";
  }

  function modInfo(key) {
    return MOD_MAP[key] || { key: key, name: key, nexus: "" };
  }

  function formatRelative(iso) {
    if (!iso) return "";
    var t = Date.parse(iso);
    if (!Number.isFinite(t)) return iso;
    var diff = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    var days = Math.floor(diff / 86400);
    if (days < 30) return days + "d ago";
    return String(iso).slice(0, 10);
  }

  function statusBadge(status) {
    if (status === "accepted") return '<span class="badge ok">Open for Voting</span>';
    if (status === "planned") return '<span class="badge warn">Planned</span>';
    if (status === "shipped") return '<span class="badge">Shipped</span>';
    if (status === "pending") return '<span class="badge accent">Pending Review</span>';
    return '<span class="badge fail">Declined</span>';
  }

  var toastEl = null;
  var toastTimer = null;
  function showToast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "fr-toast";
      toastEl.setAttribute("role", "status");
      toastEl.hidden = true;
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3800);
  }

  function apiFetch(path, opts) {
    var o = opts || {};
    var headers = Object.assign({}, o.headers || {});
    if (o.body !== undefined && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    return fetch(CFG.apiUrl + path, {
      method: o.method || "GET",
      headers: headers,
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined
    }).then(function (resp) {
      return resp.text().then(function (raw) {
        var data = null;
        try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { error: raw }; }
        if (!resp.ok) {
          var err = new Error((data && data.error) || ("HTTP " + resp.status));
          err.status = resp.status;
          throw err;
        }
        return data || {};
      });
    });
  }

  function loadPublic() {
    state.loading = true;
    state.loadError = "";
    render();
    return apiFetch("/api/requests")
      .then(function (data) {
        state.requests = Array.isArray(data.requests) ? data.requests : [];
        var voted = {};
        (data.voted_ids || []).forEach(function (id) { voted[id] = true; });
        state.votedIds = voted;
        state.loading = false;
        render();
      })
      .catch(function (err) {
        state.loading = false;
        state.loadError = (window.location.protocol === "file:")
          ? "Feature requests require the live site (file:// cannot send requests to the Worker API)."
          : ("Could not load feature requests: " + (err.message || "network error"));
        render();
      });
  }

  function loadAdmin() {
    if (!state.adminToken) return Promise.resolve();
    state.adminLoading = true;
    state.adminError = "";
    render();
    return apiFetch("/api/admin/requests", {
      headers: { Authorization: "Bearer " + state.adminToken }
    })
      .then(function (data) {
        state.adminRequests = Array.isArray(data.requests) ? data.requests : [];
        state.adminCounts = data.counts || { pending: 0, accepted: 0, planned: 0, shipped: 0, declined: 0 };
        state.adminLoading = false;
        render();
      })
      .catch(function (err) {
        state.adminLoading = false;
        if (err && err.status === 401) {
          state.adminToken = "";
          saveStoredToken("", false);
          state.adminError = "Invalid or expired maintainer token.";
        } else {
          state.adminError = "Could not load moderation queue: " + (err.message || "error");
        }
        render();
      });
  }

  function filteredPublic() {
    var terms = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = state.requests.filter(function (r) {
      if (state.modFilter !== "all" && r.mod_key !== state.modFilter) return false;
      if (state.statusFilter !== "all" && r.status !== state.statusFilter) return false;
      if (terms.length) {
        var mod = modInfo(r.mod_key);
        var hay = (r.title + " " + r.description + " " + r.requester + " " + mod.name).toLowerCase();
        for (var i = 0; i < terms.length; i++) {
          if (hay.indexOf(terms[i]) === -1) return false;
        }
      }
      return true;
    });
    list.sort(function (a, b) {
      if (state.sortBy === "newest") {
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      }
      var va = Number(a.vote_count || 0), vb = Number(b.vote_count || 0);
      if (vb !== va) return vb - va;
      return String(b.created_at || "").localeCompare(String(a.created_at || ""));
    });
    return list;
  }

  function renderPublicCard(r, isAdmin) {
    var mod = modInfo(r.mod_key);
    var voted = !!state.votedIds[r.id];
    var shipped = r.status === "shipped";
    var linkUrl = mod.nexus || mod.url || "";
    var linkLabel = mod.nexus ? "Nexus page" : (mod.url_label || "Project page");
    var nexusHtml = linkUrl
      ? '<a class="fr-nexus-link" href="' + esc(linkUrl) + '" target="_blank" rel="noopener">' + esc(linkLabel) + '</a>'
      : "";
    var noteHtml = r.maintainer_note
      ? '<div class="fr-note-box"><strong>' + esc(CFG.author) + ' note:</strong> ' + esc(r.maintainer_note) + '</div>'
      : "";
    var adminControls = isAdmin
      ? '<div class="fr-admin-bar">' +
          '<select data-admin-status="' + esc(r.id) + '" aria-label="Change status">' +
            '<option value="accepted"' + (r.status === "accepted" ? " selected" : "") + '>Open for Voting</option>' +
            '<option value="planned"' + (r.status === "planned" ? " selected" : "") + '>Planned</option>' +
            '<option value="shipped"' + (r.status === "shipped" ? " selected" : "") + '>Shipped</option>' +
            '<option value="declined">Decline (Hide)</option>' +
          '</select>' +
          '<input type="text" data-note-input="' + esc(r.id) + '" value="' + esc(r.maintainer_note) + '" maxlength="500" placeholder="Optional maintainer note...">' +
          '<button type="button" data-save-note="' + esc(r.id) + '">Save Note</button>' +
          '<button type="button" class="fr-btn-danger" data-delete-id="' + esc(r.id) + '">Delete</button>' +
        '</div>'
      : "";

    return (
      '<article class="fr-card">' +
        '<button type="button" class="fr-vote-btn" data-vote-id="' + esc(r.id) + '" aria-pressed="' + (voted ? "true" : "false") + '"' + (shipped ? ' disabled title="Voting is closed for shipped requests"' : "") + '>' +
          '<span class="fr-vote-arrow">&#9650;</span>' +
          '<span class="fr-vote-cnt">' + esc(r.vote_count) + '</span>' +
          '<span class="fr-vote-lbl">' + (shipped ? "Done" : (voted ? "Voted" : "Vote")) + '</span>' +
        '</button>' +
        '<div class="fr-card-body">' +
          '<div class="fr-card-meta">' +
            '<button type="button" class="fr-mod-pill" data-mod-chip="' + esc(mod.key) + '">' + esc(mod.name) + '</button>' +
            statusBadge(r.status) +
            nexusHtml +
          '</div>' +
          '<h3 class="fr-title">' + esc(r.title) + '</h3>' +
          '<p class="fr-desc">' + esc(r.description) + '</p>' +
          '<div class="fr-byline">' +
            '<span>Requested by <strong>' + esc(r.requester || "Anonymous Player") + '</strong></span>' +
            '<span>&middot;</span>' +
            '<time datetime="' + esc(r.created_at) + '" title="' + esc(r.created_at) + '">' + esc(formatRelative(r.created_at)) + '</time>' +
          '</div>' +
          noteHtml +
          adminControls +
        '</div>' +
      '</article>'
    );
  }

  function renderAdminSection() {
    if (!state.adminMode) return "";
    if (!state.adminToken) {
      return (
        '<section class="card card-side" style="margin-bottom:16px" aria-label="Maintainer sign in">' +
          '<div class="section-head" style="margin-top:0"><h2>Maintainer Sign-In</h2><span class="sub">Moderate pending submissions and update statuses</span></div>' +
          (state.adminError ? '<div class="notice fail" style="margin-bottom:12px"><div>' + esc(state.adminError) + '</div></div>' : "") +
          '<form id="fr-admin-login-form" class="toolbar" style="margin-bottom:6px">' +
            '<input type="password" id="fr-admin-token-input" class="grow" placeholder="Paste maintainer admin token..." required autocomplete="off">' +
            '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);cursor:pointer">' +
              '<input type="checkbox" id="fr-admin-remember"> Remember in this browser' +
            '</label>' +
            '<button type="submit" class="btn primary">Sign in</button>' +
            '<button type="button" id="fr-admin-close">Close</button>' +
          '</form>' +
        '</section>'
      );
    }

    var counts = state.adminCounts || {};
    var tabs = [
      { id: "pending", label: "Pending Queue (" + (counts.pending || 0) + ")" },
      { id: "public", label: "Public Board (" + ((counts.accepted || 0) + (counts.planned || 0) + (counts.shipped || 0)) + ")" },
      { id: "declined", label: "Declined (" + (counts.declined || 0) + ")" }
    ];
    var tabHtml = tabs.map(function (t) {
      return '<button type="button" class="tab-pill" data-admin-tab="' + t.id + '" aria-pressed="' + (state.adminTab === t.id ? "true" : "false") + '">' + esc(t.label) + '</button>';
    }).join("");

    var bodyHtml = "";
    if (state.adminLoading) {
      bodyHtml = '<div class="card" style="color:var(--muted)">Loading moderation queue...</div>';
    } else if (state.adminError) {
      bodyHtml = '<div class="notice fail"><div>' + esc(state.adminError) + '</div></div>';
    } else if (state.adminTab === "pending") {
      var pending = state.adminRequests.filter(function (r) { return r.status === "pending"; });
      bodyHtml = pending.length
        ? '<div class="fr-stack">' + pending.map(function (r) {
            var mod = modInfo(r.mod_key);
            return (
              '<article class="card">' +
                '<div class="fr-card-meta">' +
                  '<span class="badge">' + esc(mod.name) + '</span>' +
                  statusBadge(r.status) +
                  '<span style="margin-left:auto;font-size:12px;color:var(--muted)">' + esc(r.requester || "Anonymous Player") + ' &middot; ' + esc(formatRelative(r.created_at)) + '</span>' +
                '</div>' +
                '<h3 class="fr-title">' + esc(r.title) + '</h3>' +
                '<p class="fr-desc">' + esc(r.description) + '</p>' +
                '<div class="fr-admin-bar">' +
                  '<input type="text" data-note-input="' + esc(r.id) + '" value="' + esc(r.maintainer_note) + '" maxlength="500" placeholder="Optional public note (or reason if declining)...">' +
                  '<button type="button" class="fr-btn-ok" data-accept-id="' + esc(r.id) + '" data-target-status="accepted">Accept for Voting</button>' +
                  '<button type="button" data-accept-id="' + esc(r.id) + '" data-target-status="planned">Accept as Planned</button>' +
                  '<button type="button" class="fr-btn-danger" data-decline-id="' + esc(r.id) + '">Decline</button>' +
                  '<button type="button" class="fr-btn-danger" data-delete-id="' + esc(r.id) + '">Delete</button>' +
                '</div>' +
              '</article>'
            );
          }).join("") + '</div>'
        : '<div class="card" style="color:var(--muted)">Pending queue is clear.</div>';
    } else if (state.adminTab === "declined") {
      var declined = state.adminRequests.filter(function (r) { return r.status === "declined"; });
      bodyHtml = declined.length
        ? '<div class="fr-stack">' + declined.map(function (r) {
            var mod = modInfo(r.mod_key);
            return (
              '<article class="card">' +
                '<div class="fr-card-meta">' +
                  '<span class="badge">' + esc(mod.name) + '</span>' +
                  statusBadge(r.status) +
                  '<span style="margin-left:auto;font-size:12px;color:var(--muted)">' + esc(r.requester || "Anonymous Player") + ' &middot; ' + esc(formatRelative(r.created_at)) + '</span>' +
                '</div>' +
                '<h3 class="fr-title">' + esc(r.title) + '</h3>' +
                '<p class="fr-desc">' + esc(r.description) + '</p>' +
                (r.maintainer_note ? '<div class="fr-note-box"><strong>Note:</strong> ' + esc(r.maintainer_note) + '</div>' : "") +
                '<div class="fr-admin-bar">' +
                  '<button type="button" data-reopen-id="' + esc(r.id) + '">Reopen for Voting</button>' +
                  '<button type="button" class="fr-btn-danger" data-delete-id="' + esc(r.id) + '">Delete</button>' +
                '</div>' +
              '</article>'
            );
          }).join("") + '</div>'
        : '<div class="card" style="color:var(--muted)">No declined requests.</div>';
    } else {
      var pubAdmin = state.adminRequests.filter(function (r) {
        return r.status === "accepted" || r.status === "planned" || r.status === "shipped";
      });
      bodyHtml = pubAdmin.length
        ? '<div class="fr-stack">' + pubAdmin.map(function (r) { return renderPublicCard(r, true); }).join("") + '</div>'
        : '<div class="card" style="color:var(--muted)">No public requests yet.</div>';
    }

    return (
      '<section class="card card-side" style="margin-bottom:18px" aria-label="Maintainer moderation">' +
        '<div class="toolbar" style="justify-content:space-between">' +
          '<div class="pill-row">' + tabHtml + '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" id="fr-admin-refresh">Refresh</button>' +
            '<button type="button" id="fr-admin-logout">Sign out</button>' +
          '</div>' +
        '</div>' +
        bodyHtml +
      '</section>'
    );
  }

  function render() {
    var countsByMod = {};
    state.requests.forEach(function (r) {
      countsByMod[r.mod_key] = (countsByMod[r.mod_key] || 0) + 1;
    });

    var chips = [
      '<button type="button" class="kind-chip" data-mod-chip="all" aria-pressed="' + (state.modFilter === "all" ? "true" : "false") + '">All <b>(' + state.requests.length + ')</b></button>'
    ];
    MODS.forEach(function (m) {
      chips.push(
        '<button type="button" class="kind-chip" data-mod-chip="' + esc(m.key) + '" aria-pressed="' + (state.modFilter === m.key ? "true" : "false") + '">' +
          esc(m.name) + ' <b>(' + (countsByMod[m.key] || 0) + ')</b>' +
        '</button>'
      );
    });

    var submitDisabled = MODS.length === 0 ? " disabled" : "";
    var bannerHtml = state.banner
      ? '<div class="notice" style="border-left-color:var(--ok);background:var(--ok-bg)"><div>' + esc(state.banner) + '</div><button type="button" id="fr-banner-dismiss">Dismiss</button></div>'
      : "";

    var boardHtml = "";
    if (state.loading) {
      boardHtml = '<div class="card" style="color:var(--muted)">Loading feature requests...</div>';
    } else if (state.loadError) {
      boardHtml = '<div class="notice warn"><div>' + esc(state.loadError) + '</div><button type="button" id="fr-retry-btn">Retry</button></div>';
    } else {
      var list = filteredPublic();
      boardHtml = list.length
        ? '<div class="fr-stack">' + list.map(function (r) { return renderPublicCard(r, false); }).join("") + '</div>'
        : '<div class="card" style="color:var(--muted)">No accepted requests match the current filters yet.</div>';
    }

    var footerAdminLabel = state.adminMode ? "Hide Maintainer Panel" : "Maintainer";
    var platformNames = MODS.filter(function (m) { return m.kind === "platform"; }).map(function (m) { return m.name; });
    var enrolledCount = MODS.length - platformNames.length;
    var modWord = enrolledCount === 1 ? "mod" : "mods";
    var trackingLabel = platformNames.length
      ? ("Tracking " + esc(platformNames.join(" / ")) + " &amp; " + enrolledCount + " enrolled " + modWord + " by " + esc(CFG.author))
      : ("Tracking " + enrolledCount + " enrolled " + modWord + " by " + esc(CFG.author));

    appEl.innerHTML =
      bannerHtml +
      '<div class="notice">' +
        '<div><strong>Moderation Gate:</strong> New submissions go to ' + esc(CFG.author) + '\'s private queue first. Once accepted, requests appear here for community voting.</div>' +
        '<button type="button" class="btn primary" id="fr-open-submit"' + submitDisabled + '>+ Submit Feature Request</button>' +
      '</div>' +
      renderAdminSection() +
      '<div class="fr-chips">' + chips.join("") + '</div>' +
      '<div class="toolbar">' +
        '<input type="search" id="fr-search" class="grow" value="' + esc(state.search) + '" placeholder="Filter requests by title, description, or project..." aria-label="Filter feature requests">' +
        '<select id="fr-status-filter" aria-label="Filter by status">' +
          '<option value="all"' + (state.statusFilter === "all" ? " selected" : "") + '>All Public Statuses</option>' +
          '<option value="accepted"' + (state.statusFilter === "accepted" ? " selected" : "") + '>Open for Voting</option>' +
          '<option value="planned"' + (state.statusFilter === "planned" ? " selected" : "") + '>Planned</option>' +
          '<option value="shipped"' + (state.statusFilter === "shipped" ? " selected" : "") + '>Shipped</option>' +
        '</select>' +
        '<select id="fr-sort" aria-label="Sort requests">' +
          '<option value="votes"' + (state.sortBy === "votes" ? " selected" : "") + '>Sort: Most Voted</option>' +
          '<option value="newest"' + (state.sortBy === "newest" ? " selected" : "") + '>Sort: Newest</option>' +
        '</select>' +
      '</div>' +
      boardHtml +
      '<div class="fr-foot-bar">' +
        '<span>' + trackingLabel + ' &middot; Powered by Cloudflare Workers &amp; D1</span>' +
        '<button type="button" id="fr-admin-toggle">' + footerAdminLabel + '</button>' +
      '</div>';
  }

  var modalEl = document.getElementById("fr-modal");
  var modalFormEl = document.getElementById("fr-submit-form");
  var modSelEl = document.getElementById("fr-mod");
  var titleEl = document.getElementById("fr-title");
  var descEl = document.getElementById("fr-desc");
  var authorEl = document.getElementById("fr-author");
  var titleCountEl = document.getElementById("fr-title-count");
  var descCountEl = document.getElementById("fr-desc-count");
  var submitErrEl = document.getElementById("fr-submit-err");
  var submitBtnEl = document.getElementById("fr-submit-btn");
  var turnstileBoxEl = document.getElementById("fr-turnstile-box");

  function showSubmitError(msg) {
    if (!submitErrEl) return;
    if (!msg) {
      submitErrEl.hidden = true;
      submitErrEl.textContent = "";
    } else {
      submitErrEl.textContent = msg;
      submitErrEl.hidden = false;
    }
  }

  function mountTurnstile(attempts) {
    if (!turnstileBoxEl || !state.modalOpen) return;
    if (!window.turnstile || typeof window.turnstile.render !== "function") {
      if (attempts < 25) {
        setTimeout(function () { mountTurnstile(attempts + 1); }, 200);
      } else {
        turnstileBoxEl.innerHTML = '<span style="font-size:12px;color:var(--warn)">Turnstile widget could not load. Check content blockers and reopen this form.</span>';
      }
      return;
    }
    if (state.turnstileWidgetId !== null) {
      try { window.turnstile.remove(state.turnstileWidgetId); } catch (_) {}
      state.turnstileWidgetId = null;
    }
    turnstileBoxEl.innerHTML = "";
    state.turnstileToken = "";
    state.turnstileWidgetId = window.turnstile.render(turnstileBoxEl, {
      sitekey: CFG.turnstileSitekey,
      action: "submit_feature_request",
      theme: activeTheme(),
      callback: function (tok) {
        state.turnstileToken = tok || "";
        showSubmitError("");
      },
      "expired-callback": function () {
        state.turnstileToken = "";
      },
      "error-callback": function () {
        state.turnstileToken = "";
        showSubmitError("Turnstile verification failed. Please try the check again.");
      }
    });
  }

  function openModal() {
    if (!modalEl || !MODS.length) return;
    var platItems = MODS.filter(function (m) { return m.kind === "platform"; });
    var modItems = MODS.filter(function (m) { return m.kind !== "platform"; });
    if (platItems.length && modItems.length) {
      modSelEl.innerHTML =
        '<optgroup label="Platform">' +
          platItems.map(function (m) { return '<option value="' + esc(m.key) + '">' + esc(m.name) + '</option>'; }).join("") +
        '</optgroup>' +
        '<optgroup label="' + esc(CFG.author) + "'s Mods" + '">' +
          modItems.map(function (m) { return '<option value="' + esc(m.key) + '">' + esc(m.name) + '</option>'; }).join("") +
        '</optgroup>';
    } else {
      modSelEl.innerHTML = MODS.map(function (m) {
        return '<option value="' + esc(m.key) + '">' + esc(m.name) + '</option>';
      }).join("");
    }
    if (state.modFilter !== "all" && MOD_MAP[state.modFilter]) {
      modSelEl.value = state.modFilter;
    }
    titleEl.value = "";
    descEl.value = "";
    authorEl.value = "";
    titleCountEl.textContent = "0 / 120";
    descCountEl.textContent = "0 / 1000";
    showSubmitError("");
    state.modalOpen = true;
    modalEl.hidden = false;
    mountTurnstile(0);
    titleEl.focus();
  }

  function closeModal() {
    if (!modalEl) return;
    state.modalOpen = false;
    modalEl.hidden = true;
    state.turnstileToken = "";
  }

  function readNote(id) {
    var input = appEl.querySelector('[data-note-input="' + id + '"]');
    return input ? input.value.trim() : undefined;
  }

  function adminPatch(id, payload, okMsg) {
    return apiFetch("/api/admin/requests/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { Authorization: "Bearer " + state.adminToken },
      body: payload
    })
      .then(function () {
        showToast(okMsg);
        return Promise.all([loadAdmin(), loadPublic()]);
      })
      .catch(function (err) {
        showToast("Action failed: " + (err.message || "error"));
      });
  }

  appEl.addEventListener("click", function (e) {
    var t = e.target;
    if (!t) return;

    if (t.closest("#fr-open-submit")) { openModal(); return; }
    if (t.closest("#fr-banner-dismiss")) { state.banner = ""; render(); return; }
    if (t.closest("#fr-retry-btn")) { loadPublic(); return; }

    if (t.closest("#fr-admin-toggle")) {
      state.adminMode = !state.adminMode;
      render();
      if (state.adminMode && state.adminToken) loadAdmin();
      return;
    }
    if (t.closest("#fr-admin-close")) {
      state.adminMode = false;
      render();
      return;
    }
    if (t.closest("#fr-admin-refresh")) {
      loadAdmin();
      loadPublic();
      return;
    }
    if (t.closest("#fr-admin-logout")) {
      state.adminToken = "";
      state.adminRequests = [];
      saveStoredToken("", false);
      render();
      return;
    }

    var chip = t.closest("[data-mod-chip]");
    if (chip) {
      state.modFilter = chip.getAttribute("data-mod-chip") || "all";
      render();
      return;
    }

    var aTab = t.closest("[data-admin-tab]");
    if (aTab) {
      state.adminTab = aTab.getAttribute("data-admin-tab") || "pending";
      render();
      return;
    }

    var voteBtn = t.closest("[data-vote-id]");
    if (voteBtn) {
      var id = voteBtn.getAttribute("data-vote-id");
      if (!id || voteBtn.disabled) return;
      voteBtn.disabled = true;
      apiFetch("/api/requests/" + encodeURIComponent(id) + "/vote", { method: "POST" })
        .then(function (res) {
          var nextCnt = Number(res.vote_count || 0);
          state.requests.forEach(function (r) {
            if (r.id === id) r.vote_count = nextCnt;
          });
          state.adminRequests.forEach(function (r) {
            if (r.id === id) r.vote_count = nextCnt;
          });
          if (res.voted) state.votedIds[id] = true;
          else delete state.votedIds[id];
          render();
        })
        .catch(function (err) {
          voteBtn.disabled = false;
          showToast("Vote failed: " + (err.message || "error"));
        });
      return;
    }

    var acceptBtn = t.closest("[data-accept-id]");
    if (acceptBtn) {
      var aid = acceptBtn.getAttribute("data-accept-id");
      var nextSt = acceptBtn.getAttribute("data-target-status") || "accepted";
      var noteVal = readNote(aid);
      var body = { status: nextSt };
      if (noteVal !== undefined) body.maintainer_note = noteVal;
      adminPatch(aid, body, nextSt === "planned" ? "Accepted as Planned." : "Accepted for public voting.");
      return;
    }

    var decBtn = t.closest("[data-decline-id]");
    if (decBtn) {
      var did = decBtn.getAttribute("data-decline-id");
      var dNote = readNote(did);
      var dBody = { status: "declined" };
      if (dNote !== undefined) dBody.maintainer_note = dNote;
      adminPatch(did, dBody, "Request declined.");
      return;
    }

    var reopenBtn = t.closest("[data-reopen-id]");
    if (reopenBtn) {
      var rid = reopenBtn.getAttribute("data-reopen-id");
      adminPatch(rid, { status: "accepted" }, "Reopened for voting.");
      return;
    }

    var saveNoteBtn = t.closest("[data-save-note]");
    if (saveNoteBtn) {
      var nid = saveNoteBtn.getAttribute("data-save-note");
      var nVal = readNote(nid) || "";
      adminPatch(nid, { maintainer_note: nVal }, "Saved maintainer note.");
      return;
    }

    var delBtn = t.closest("[data-delete-id]");
    if (delBtn) {
      var delId = delBtn.getAttribute("data-delete-id");
      if (!window.confirm("Permanently delete this request and its votes?")) return;
      apiFetch("/api/admin/requests/" + encodeURIComponent(delId), {
        method: "DELETE",
        headers: { Authorization: "Bearer " + state.adminToken }
      })
        .then(function () {
          showToast("Request deleted.");
          return Promise.all([loadAdmin(), loadPublic()]);
        })
        .catch(function (err) {
          showToast("Delete failed: " + (err.message || "error"));
        });
    }
  });

  appEl.addEventListener("submit", function (e) {
    if (!e.target || e.target.id !== "fr-admin-login-form") return;
    e.preventDefault();
    var tokInput = document.getElementById("fr-admin-token-input");
    var remInput = document.getElementById("fr-admin-remember");
    var token = tokInput ? tokInput.value.trim() : "";
    if (!token) return;
    state.adminToken = token;
    saveStoredToken(token, !!(remInput && remInput.checked));
    loadAdmin();
  });

  appEl.addEventListener("input", function (e) {
    if (e.target && e.target.id === "fr-search") {
      var pos = e.target.selectionStart;
      state.search = e.target.value;
      render();
      var el = document.getElementById("fr-search");
      if (el) {
        el.focus();
        if (typeof pos === "number") el.setSelectionRange(pos, pos);
      }
    }
  });

  appEl.addEventListener("change", function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === "fr-status-filter") { state.statusFilter = t.value; render(); return; }
    if (t.id === "fr-sort") { state.sortBy = t.value; render(); return; }
    var stId = t.getAttribute("data-admin-status");
    if (stId) {
      var note = readNote(stId);
      var payload = { status: t.value };
      if (note !== undefined) payload.maintainer_note = note;
      adminPatch(stId, payload, "Updated status.");
    }
  });

  if (modalEl) {
    document.getElementById("fr-modal-close").addEventListener("click", closeModal);
    document.getElementById("fr-modal-cancel").addEventListener("click", closeModal);
    modalEl.addEventListener("click", function (e) {
      if (e.target === modalEl) closeModal();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.modalOpen) closeModal();
    });
    titleEl.addEventListener("input", function () {
      titleCountEl.textContent = titleEl.value.length + " / 120";
    });
    descEl.addEventListener("input", function () {
      descCountEl.textContent = descEl.value.length + " / 1000";
    });
    modalFormEl.addEventListener("submit", function (e) {
      e.preventDefault();
      if (state.submitting) return;
      var modKey = modSelEl.value;
      var title = titleEl.value.trim();
      var description = descEl.value.trim();
      var requester = authorEl.value.trim();

      if (title.length < 5 || title.length > 120) {
        showSubmitError("Short title must be between 5 and 120 characters.");
        return;
      }
      if (description.length < 10 || description.length > 1000) {
        showSubmitError("Details must be between 10 and 1000 characters.");
        return;
      }
      if (!state.turnstileToken) {
        showSubmitError("Complete the Cloudflare Turnstile verification check before submitting.");
        return;
      }

      state.submitting = true;
      submitBtnEl.disabled = true;
      showSubmitError("");

      apiFetch("/api/requests", {
        method: "POST",
        body: {
          mod_key: modKey,
          title: title,
          description: description,
          requester: requester,
          turnstile_token: state.turnstileToken
        }
      })
        .then(function () {
          state.submitting = false;
          submitBtnEl.disabled = false;
          if (window.turnstile && state.turnstileWidgetId !== null) {
            try { window.turnstile.reset(state.turnstileWidgetId); } catch (_) {}
          }
          closeModal();
          state.banner = "Request received! It is now in " + CFG.author + "'s private pending queue and stays hidden until accepted.";
          render();
          if (state.adminMode && state.adminToken) loadAdmin();
        })
        .catch(function (err) {
          state.submitting = false;
          submitBtnEl.disabled = false;
          state.turnstileToken = "";
          if (window.turnstile && state.turnstileWidgetId !== null) {
            try { window.turnstile.reset(state.turnstileWidgetId); } catch (_) {}
          }
          showSubmitError(err.message || "Could not submit request.");
        });
    });
  }

  loadPublic();
  if (state.adminMode && state.adminToken) {
    loadAdmin();
  }
})();

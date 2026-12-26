(() => {
  'use strict';

  const OWNER = 'mu16888';
  const REPO = 'dabao-dashboard';
  const API = 'https://api.github.com';
  const CACHE_KEY = 'dabao-dashboard:cache:v1';
  const RADAR_LIMIT = 9;

  const TYPE_NAMES = ['内容推广', '开源技能', '博客', '项目雷达'];
  const PLATFORM_NAMES = ['知乎', '掘金', '头条'];
  const TYPE_COLORS = {
    '内容推广': '#e39a5c',
    '开源技能': '#4cc2b0',
    '博客': '#6aa8ff',
    '项目雷达': '#a7b0be',
  };
  const PLATFORM_COLORS = {
    '知乎': '#4f9cff',
    '掘金': '#5b8cff',
    '头条': '#ef6a6f',
  };
  const LANG_COLORS = {
    JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', HTML: '#e34c26',
    CSS: '#663399', SCSS: '#c6538c', Go: '#00ADD8', Rust: '#dea584', Vue: '#41b883',
    Shell: '#89e051', Java: '#b07219', 'C++': '#f34b7d', C: '#555555', Ruby: '#701516',
    PHP: '#4F5D95', Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB',
    'Jupyter Notebook': '#DA5B0B', Dockerfile: '#384d54', Astro: '#ff5a03',
  };
  const COLUMNS = [
    { id: 'todo', name: '待办', sub: '排队等待', color: '#94a3b8' },
    { id: 'doing', name: '进行中', sub: '正在推进', color: '#60a5fa' },
    { id: 'ready', name: '待发', sub: '成稿已备，等待发布', color: '#f0a94a' },
    { id: 'done', name: '已完成', sub: '已交付', color: '#4fb97a' },
  ];
  const SYNC_TEXT = {
    loading: '同步中',
    live: '实时数据',
    partial: '部分实时',
    offline: '离线快照',
    cache: '本地缓存',
    snapshot: '快照数据',
    error: '连接失败',
  };
  const SYNC_TITLE = {
    loading: '正在向 GitHub 公开 API 拉取最新数据',
    live: '已连接 GitHub 公开 API',
    partial: '部分数据拉取失败，其余为实时数据',
    offline: 'GitHub API 暂不可用，正在显示最近一次快照',
    cache: '正在显示上次成功同步的本地缓存',
    snapshot: '正在显示内置离线快照',
    error: 'GitHub API 暂不可用，也没有可用的快照',
  };

  const SNAP = (window.DABAO_SNAPSHOT && typeof window.DABAO_SNAPSHOT === 'object') ? window.DABAO_SNAPSHOT : { issues: [], repos: [] };

  const state = {
    issues: [],
    repos: [],
    syncedAt: null,
    source: 'snapshot',
    filter: '全部',
    query: '',
    radarExpanded: false,
    loading: false,
  };

  const els = {
    syncPill: document.getElementById('syncPill'),
    syncText: document.getElementById('syncText'),
    refreshBtn: document.getElementById('refreshBtn'),
    todayLabel: document.getElementById('todayLabel'),
    greeting: document.getElementById('greeting'),
    lede: document.getElementById('lede'),
    stats: document.getElementById('stats'),
    filters: document.getElementById('filters'),
    searchInput: document.getElementById('searchInput'),
    board: document.getElementById('board'),
    repoGrid: document.getElementById('repoGrid'),
    radarToggle: document.getElementById('radarToggle'),
    footSync: document.getElementById('footSync'),
    newIssueLink: document.getElementById('newIssueLink'),
    toast: document.getElementById('toast'),
  };

  /* ---------- helpers ---------- */

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const labelNames = (issue) => (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name)).filter(Boolean);

  function columnOf(issue) {
    if (issue.state === 'closed') return 'done';
    const names = labelNames(issue);
    if (names.includes('待发')) return 'ready';
    if (names.includes('进行中')) return 'doing';
    return 'todo';
  }

  function shanghaiParts(date) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hour12: false,
    }).formatToParts(date);
    const out = {};
    for (const p of parts) out[p.type] = Number(p.value);
    if (out.hour === 24) out.hour = 0;
    return out;
  }

  function relativeTime(iso) {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '';
    const diff = Date.now() - t;
    if (diff < 0) return '刚刚';
    const m = Math.floor(diff / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m} 分钟前`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} 小时前`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d} 天前`;
    const p = shanghaiParts(new Date(iso));
    return `${p.month}月${p.day}日`;
  }

  function formatDateTime(iso) {
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) return '—';
    const p = shanghaiParts(t);
    const pad = (n) => String(n).padStart(2, '0');
    return `${p.month}月${p.day}日 ${pad(p.hour)}:${pad(p.minute)}`;
  }

  function excerptOf(body) {
    if (!body) return '';
    const lines = String(body).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const raw of lines) {
      if (/^(#{1,6}\s|[-*+]\s|\d+\.\s|>|\||!\[|---)/.test(raw)) continue;
      const text = raw
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .trim();
      if (text.length >= 6) return text;
    }
    return '';
  }

  function readCache() {
    try {
      const raw = window.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.issues)) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function writeCache() {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({
        ts: state.syncedAt,
        issues: state.issues,
        repos: state.repos,
      }));
    } catch (err) {
      /* 存储满或被禁用时忽略，不影响页面 */
    }
  }

  let toastTimer = null;
  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('is-visible'), 2200);
  }

  function setSync(kind) {
    const key = SYNC_TEXT[kind] ? kind : 'snapshot';
    els.syncPill.className = `sync-pill is-${key === 'loading' ? 'loading' : key === 'live' ? 'live' : key === 'partial' || key === 'offline' ? 'partial' : 'offline'}`;
    els.syncText.textContent = SYNC_TEXT[key];
    els.syncPill.title = SYNC_TITLE[key] || '';
  }

  /* ---------- data ---------- */

  async function fetchJSON(url, timeoutMs = 9000) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: ctrl.signal,
        cache: 'no-store',
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function loadLive(options = {}) {
    if (state.loading) return;
    state.loading = true;
    setSync('loading');
    els.refreshBtn.classList.add('is-spinning');

    const [issuesRes, reposRes] = await Promise.allSettled([
      fetchJSON(`${API}/repos/${OWNER}/${REPO}/issues?state=all&per_page=100&sort=updated`),
      fetchJSON(`${API}/users/${OWNER}/repos?per_page=100&sort=pushed`),
    ]);

    let issuesOk = false;
    let reposOk = false;
    let failure = null;

    if (issuesRes.status === 'fulfilled' && Array.isArray(issuesRes.value)) {
      state.issues = issuesRes.value.filter((item) => !item.pull_request);
      issuesOk = true;
    } else {
      failure = issuesRes.reason;
    }
    if (reposRes.status === 'fulfilled' && Array.isArray(reposRes.value)) {
      state.repos = reposRes.value;
      reposOk = true;
    } else if (!failure) {
      failure = reposRes.reason;
    }

    if (issuesOk || reposOk) {
      state.syncedAt = new Date().toISOString();
      state.source = issuesOk && reposOk ? 'live' : 'partial';
      writeCache();
    } else {
      state.source = state.issues.length ? 'offline' : 'error';
      if (failure) console.warn('[dabao-dashboard] GitHub API 请求失败，已回退到本地数据：', failure.message || failure);
    }

    state.loading = false;
    els.refreshBtn.classList.remove('is-spinning');
    renderAll();

    if (options.toast) {
      if (issuesOk || reposOk) toast('已同步最新数据');
      else toast(failure && failure.status === 403 ? 'GitHub API 已限流，继续显示快照' : 'GitHub API 暂时不可用，继续显示快照');
    }
  }

  /* ---------- render: header & stats ---------- */

  function countByColumn(issues) {
    const counts = { todo: 0, doing: 0, ready: 0, done: 0 };
    for (const issue of issues) counts[columnOf(issue)] += 1;
    return counts;
  }

  function renderHeader() {
    const now = new Date();
    const dateText = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
    }).format(now);
    els.todayLabel.textContent = dateText;

    const { hour } = shanghaiParts(now);
    let greet = '晚上好';
    if (hour < 5) greet = '凌晨好';
    else if (hour < 11) greet = '上午好';
    else if (hour < 13) greet = '中午好';
    else if (hour < 18) greet = '下午好';
    els.greeting.textContent = `${greet}，打工豹。`;

    const counts = countByColumn(state.issues);
    if (!state.issues.length) {
      els.lede.textContent = '还没读到卡片。等 GitHub API 恢复后会自动出现，也可以先点右上角刷新。';
    } else if (counts.ready > 0) {
      els.lede.innerHTML = `今天有 <strong>${counts.ready}</strong> 篇成稿等你发布，${counts.doing} 项正在推进，${counts.todo} 项排在待办。`;
    } else {
      els.lede.innerHTML = `目前没有待发成稿，${counts.doing} 项正在推进，${counts.todo} 项排在待办。`;
    }
  }

  function renderStats() {
    const counts = countByColumn(state.issues);
    const order = ['ready', 'doing', 'todo', 'done'];
    const byId = Object.fromEntries(COLUMNS.map((c) => [c.id, c]));
    els.stats.innerHTML = order.map((id) => {
      const col = byId[id];
      return `
        <div class="stat ${id === 'ready' ? 'stat--ready' : ''}" style="--c:${col.color}">
          <span class="stat-value">${counts[id] || 0}</span>
          <span class="stat-label"><i></i>${esc(col.name)}</span>
        </div>`;
    }).join('');
  }

  /* ---------- render: filters & board ---------- */

  function renderFilters() {
    const total = state.issues.length;
    const typeCounts = {};
    for (const issue of state.issues) {
      for (const name of labelNames(issue)) {
        if (TYPE_NAMES.includes(name)) typeCounts[name] = (typeCounts[name] || 0) + 1;
      }
    }
    const chips = [{ name: '全部', count: total, color: '#f0a94a' }]
      .concat(TYPE_NAMES.map((name) => ({ name, count: typeCounts[name] || 0, color: TYPE_COLORS[name] })));

    els.filters.innerHTML = chips.map((chip) => {
      const active = state.filter === chip.name;
      const dot = chip.name === '全部' ? '' : `<span class="fdot" style="--c:${chip.color}"></span>`;
      return `<button class="filter" type="button" data-filter="${esc(chip.name)}" aria-pressed="${active}">${dot}${esc(chip.name)}<span class="fcount">${chip.count}</span></button>`;
    }).join('');
  }

  function matchesFilters(issue) {
    const names = labelNames(issue);
    if (state.filter !== '全部' && !names.includes(state.filter)) return false;
    const q = state.query.trim().toLowerCase();
    if (q) {
      const haystack = `${issue.title || ''}\n${issue.body || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  function cardHTML(issue, columnId, index) {
    const names = labelNames(issue);
    const typeName = names.find((n) => TYPE_NAMES.includes(n));
    const platforms = names.filter((n) => PLATFORM_NAMES.includes(n));
    const typeColor = typeName ? (TYPE_COLORS[typeName] || '#94a3b8') : '#94a3b8';
    const excerpt = excerptOf(issue.body);
    const badge = typeName
      ? `<span class="badge" style="--c:${typeColor}">${esc(typeName)}</span>`
      : `<span class="badge" style="--c:#94a3b8">未分类</span>`;
    const chips = platforms.map((name) => `<span class="plat" style="--c:${PLATFORM_COLORS[name] || '#94a3b8'}">${esc(name)}</span>`).join('');
    const stamp = relativeTime(issue.updated_at || issue.created_at);
    const url = issue.html_url || `https://github.com/${OWNER}/${REPO}/issues/${issue.number}`;

    return `
      <li class="card card--${columnId}" style="animation-delay:${Math.min(index, 6) * 28}ms">
        <div class="card-top">
          ${badge}
          <span class="card-num">#${esc(issue.number)}</span>
        </div>
        <h3 class="card-title">
          <a href="${esc(url)}" target="_blank" rel="noopener">${esc(issue.title)}</a>
        </h3>
        ${excerpt ? `<p class="card-excerpt">${esc(excerpt)}</p>` : ''}
        <div class="card-foot">
          ${chips}
          <span class="card-date" title="最近更新：${esc(formatDateTime(issue.updated_at))}">${esc(stamp)}</span>
        </div>
      </li>`;
  }

  function renderBoard() {
    const filtered = state.issues.filter(matchesFilters);
    const hasFilter = state.filter !== '全部' || state.query.trim() !== '';

    els.board.innerHTML = COLUMNS.map((col) => {
      const items = filtered
        .filter((issue) => columnOf(issue) === col.id)
        .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
      const body = items.length
        ? items.map((issue, i) => cardHTML(issue, col.id, i)).join('')
        : `<li class="col-empty">${hasFilter ? '没有符合条件的卡片' : '这一列暂时是空的'}</li>`;
      return `
        <section class="column ${col.id === 'ready' ? 'column--ready' : ''}" style="--c:${col.color}" aria-label="${esc(col.name)}">
          <header class="col-head">
            <span class="col-dot" aria-hidden="true"></span>
            <span class="col-name">${esc(col.name)}</span>
            <span class="col-count">${items.length}</span>
            <span class="col-sub">${esc(col.sub)}</span>
          </header>
          <ol class="col-body">${body}</ol>
        </section>`;
    }).join('');
  }

  /* ---------- render: repo radar ---------- */

  function renderRadar() {
    const repos = [...state.repos].sort((a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0));
    if (!repos.length) {
      els.repoGrid.innerHTML = '<div class="repo-card"><p class="repo-desc is-empty">仓库列表暂时无法读取，稍后刷新再试。</p></div>';
      els.radarToggle.hidden = true;
      return;
    }

    els.repoGrid.innerHTML = repos.map((repo, index) => {
      const hidden = !state.radarExpanded && index >= RADAR_LIMIT ? ' is-hidden' : '';
      const langColor = LANG_COLORS[repo.language] || '#8b949e';
      const lang = repo.language
        ? `<span><i class="lang-dot" style="--c:${langColor}"></i>${esc(repo.language)}</span>`
        : '';
      const desc = repo.description
        ? `<p class="repo-desc">${esc(repo.description)}</p>`
        : '<p class="repo-desc is-empty">暂无描述</p>';
      const tags = [
        repo.fork ? '<span class="tag">fork</span>' : '',
        repo.archived ? '<span class="tag">归档</span>' : '',
      ].join('');
      return `
        <article class="repo-card${hidden}">
          <div class="repo-head">
            <a class="repo-name" href="${esc(repo.html_url || `https://github.com/${OWNER}/${repo.name}`)}" target="_blank" rel="noopener" title="${esc(repo.name)}">${esc(repo.name)}</a>
            ${tags}
          </div>
          ${desc}
          <div class="repo-meta">
            ${lang}
            <span title="Star 数">★ ${esc(repo.stargazers_count || 0)}</span>
            <span class="repo-pushed" title="最近推送：${esc(formatDateTime(repo.pushed_at))}">${esc(relativeTime(repo.pushed_at))}</span>
          </div>
        </article>`;
    }).join('');

    if (repos.length > RADAR_LIMIT) {
      els.radarToggle.hidden = false;
      els.radarToggle.textContent = state.radarExpanded ? '收起' : `展开全部 ${repos.length} 个仓库`;
    } else {
      els.radarToggle.hidden = true;
    }
  }

  /* ---------- render: status & footer ---------- */

  function renderFooter() {
    const when = state.syncedAt ? formatDateTime(state.syncedAt) : '—';
    const label = state.source === 'live' ? '已实时同步' : state.source === 'partial' ? '部分同步' : '快照时间';
    els.footSync.textContent = `${label} ${when}`;
    setSync(state.loading ? 'loading' : state.source);
  }

  function renderAll() {
    renderHeader();
    renderStats();
    renderFilters();
    renderBoard();
    renderRadar();
    renderFooter();
  }

  /* ---------- events ---------- */

  els.filters.addEventListener('click', (event) => {
    const btn = event.target.closest('.filter');
    if (!btn) return;
    const next = btn.dataset.filter || '全部';
    if (next === state.filter) return;
    state.filter = next;
    renderFilters();
    renderBoard();
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = els.searchInput.value || '';
      renderBoard();
    }, 120);
  });

  els.refreshBtn.addEventListener('click', () => loadLive({ toast: true }));

  els.radarToggle.addEventListener('click', () => {
    state.radarExpanded = !state.radarExpanded;
    renderRadar();
  });

  els.newIssueLink.href = `https://github.com/${OWNER}/${REPO}/issues/new?labels=${encodeURIComponent('待办')}`;

  /* ---------- boot ---------- */

  const cached = readCache();
  if (cached && Array.isArray(cached.issues) && cached.issues.length) {
    state.issues = cached.issues;
    state.repos = Array.isArray(cached.repos) ? cached.repos : (SNAP.repos || []);
    state.syncedAt = cached.ts || null;
    state.source = 'cache';
  } else {
    state.issues = Array.isArray(SNAP.issues) ? SNAP.issues : [];
    state.repos = Array.isArray(SNAP.repos) ? SNAP.repos : [];
    state.syncedAt = SNAP.generated_at || null;
    state.source = 'snapshot';
  }

  renderAll();
  loadLive();
})();

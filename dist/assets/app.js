/* ==========================================================================
   决斗图鉴 · Duel Codex
   Vanilla JS card archive. Data is bundled locally for instant, private search.
   ========================================================================== */

(() => {
  "use strict";

  const CDN_BASE = "https://cdn.233.momobako.com/ygoimg/ygopro";
  const PAGE_SIZE = 24;
  const FAVORITES_KEY = "duel-codex.favorites.v1";
  const DECK_KEY = "duel-codex.deck.v1";
  const DECK_ZONES = ["main", "extra", "side"];
  const DECK_ZONE_INFO = {
    main: { label: "主卡组", short: "主", limit: 60, targetMin: 40, targetMax: 60 },
    extra: { label: "额外卡组", short: "额外", limit: 15, targetMin: 0, targetMax: 15 },
    side: { label: "副卡组", short: "副", limit: 15, targetMin: 0, targetMax: 15 },
  };
  const EXTRA_DECK_TAGS = new Set(["融合", "同调", "超量", "连接"]);
  // 少数卡在 YGOPro 数据里缺少融合标记（例如元素英雄 新宇侠），手动补充。
  const EXTRA_DECK_OVERRIDES = new Set([89943723]);
  const MAX_COPIES = 3;
  const KIND_LABELS = { monster: "怪兽", spell: "魔法", trap: "陷阱" };
  const KIND_EN = { monster: "MONSTER", spell: "SPELL", trap: "TRAP" };
  const BAN_LABELS = { forbidden: "禁止", limited: "限制", semi: "准限制" };
  const BAN_DESCRIPTIONS = {
    forbidden: "这些卡片不能加入卡组。",
    limited: "卡组中最多只能放入 1 张。",
    semi: "卡组中最多只能放入 2 张。",
  };
  const SUPPORT_CATEGORY_LABELS = {
    hand: "加入手牌",
    summon: "特殊召唤",
    place: "放置到场上",
    set: "盖放到场上",
    grave: "送去墓地",
  };
  const GENERIC_ACCESS_METHODS = [
    { key: "hand", regex: /加入手[卡牌]|加入.{0,8}手[卡牌]/g },
    { key: "summon", regex: /特殊召唤/g },
    { key: "place", regex: /放置|放到场上/g },
    { key: "set", regex: /盖放|覆盖|里侧.{0,4}(?:放置|盖放)/g },
    { key: "grave", regex: /送去墓地|送入墓地|送墓/g },
  ];
  const EXTRA_SUMMON_METHODS = [
    { tag: "融合", label: "融合召唤", icon: "融" },
    { tag: "同调", label: "同调召唤", icon: "同" },
    { tag: "超量", label: "超量召唤", icon: "超" },
    { tag: "连接", label: "连接召唤", icon: "连" },
  ];
  const SUPPORT_RESULT_LIMIT = 80;
  const ATTR_ORDER = ["光", "暗", "地", "水", "炎", "风", "神"];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const numberFormatter = new Intl.NumberFormat("zh-CN");
  const formatNumber = (value) => numberFormatter.format(value);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = {
    ready: false,
    cards: [],
    meta: null,
    banlist: null,
    cardById: new Map(),
    featured: [],
    query: "",
    kind: "all",
    sort: "relevance",
    filters: emptyFilters(),
    draft: emptyFilters(),
    results: [],
    visible: PAGE_SIZE,
    rendered: 0,
    view: "search",
    favorites: new Set(),
    deck: {
      name: "我的卡组",
      main: {},
      extra: {},
      side: {},
      enforceBanlist: true,
    },
    currentDetail: null,
    detailList: [],
    detailIndex: -1,
    detailOpen: false,
    supportAnalysis: null,
    supportTab: "hand",
    supportCache: new Map(),
    banGroup: "forbidden",
    banQuery: "",
    banCards: [],
    heroCard: null,
  };

  const el = {};
  const locks = new Set();
  let searchTimer = 0;
  let previewTimer = 0;
  let banTimer = 0;
  let toastTimer = 0;
  let filterCloseTimer = 0;
  let detailCloseTimer = 0;
  let clearFavoritesTimer = 0;
  let clearFavoritesArmed = false;
  let clearDeckTimer = 0;
  let clearDeckArmed = false;
  let previousFocus = null;
  let bgHeroTiltBound = false;
  let referenceIndex = new Map();
  let genericAccessRecords = null;

  init();

  /* ========================================================================
     Boot & data
     ======================================================================== */

  function init() {
    cacheElements();
    readUrlState();
    state.favorites = loadFavorites();
    state.deck = loadDeck();
    bindEvents();
    setupHeroTilt();
    updateFavoriteChrome();
    updateDeckChrome();
    updateSearchClear();

    updateKindTabs();
    loadData();
    registerServiceWorker();
  }

  function cacheElements() {
    const ids = [
      "siteHeader", "loadingLine", "dataPill", "searchForm", "searchInput", "searchClear",
      "randomButton", "heroCardWrap", "heroCardImage", "heroCardName", "heroCardMeta",
      "heroCardId", "archive", "resultsTitle", "resultsSubtitle", "resultsCount",
      "sortSelect", "filterButton", "filterBadge", "activeFilters", "resultsGrid",
      "emptyState", "loadArea", "loadMoreButton", "loadMoreHint", "navFavCount",
      "filterOverlay", "filterDrawer", "filterClose", "filterReset", "filterApply",
      "filterPreviewCount", "attrChips", "raceChips", "tagChips", "levelMin",
      "levelMax", "atkMin", "atkMax", "cardModal", "detailClose", "detailCard",
      "detailImage", "detailName", "detailSubnames", "detailPassword", "detailBan",
      "detailBadges", "detailStats", "detailEffectBlock", "detailEffect",
      "detailPendBlock", "detailPend", "detailSupportBlock", "detailSupportTitle",
      "detailSupportTotal", "detailSupportBody", "detailFacts", "detailFavorite", "detailCopy",
      "detailShare", "detailExternal", "detailPosition", "prevCard", "nextCard",
      "banlistDate", "banGrid", "banEmpty", "banlistIntro", "banSearchInput",
      "banCountForbidden", "banCountLimited", "banCountSemi", "banlistSync",
      "favoritesGrid", "favoritesEmpty", "favoritesCount", "clearFavorites",
      "navDeckCount", "deckBoard", "deckName", "deckLegality", "deckTotal",
      "deckBreakdown", "deckEnforceBan", "deckMainCount", "deckExtraCount",
      "deckSideCount", "deckMainProgress", "deckExtraProgress", "deckSideProgress",
      "deckMainList", "deckExtraList", "deckSideList", "deckCopy", "deckExport",
      "deckClear", "detailDeckStrip", "detailDeckCount", "detailDeckAdd",
      "detailDeckAddLabel", "detailDeckSide", "footerDate", "toast",
    ];
    ids.forEach((id) => {
      el[id] = document.getElementById(id);
    });
    el.views = {
      search: document.getElementById("view-search"),
      deck: document.getElementById("view-deck"),
      banlist: document.getElementById("view-banlist"),
      favorites: document.getElementById("view-favorites"),
    };
    el.navLinks = $$(".nav-link");
    el.heroArt = $(".hero-art");
    el.heroCard = $(".hero-card", el.heroCardWrap);
    el.detailPanel = $(".detail-panel", el.cardModal);
    el.detailContent = $(".detail-content", el.cardModal);
  }

  async function loadData() {
    try {
      const [meta, cards, banlist] = await Promise.all([
        fetchJson("data/meta.json"),
        fetchJson("data/cards.json"),
        fetchJson("data/banlist.json"),
      ]);
      if (!Array.isArray(cards) || !meta) throw new Error("卡片数据格式异常");
      state.meta = meta;
      state.cards = cards;
      state.banlist = banlist;
      prepareCards();

      // Favorites are local-only; quietly discard IDs that no longer exist.
      const validIds = new Set(state.cards.map((card) => card.id));
      const validFavorites = [...state.favorites].filter((id) => validIds.has(id));
      if (validFavorites.length !== state.favorites.size) {
        state.favorites = new Set(validFavorites);
        persistFavorites();
      }
      if (sanitizeDeck(validIds)) persistDeck();

      populateLevelOptions();
      populateStaticCopy();
      renderHero();
      updateBanCounts();
      updateFavoriteChrome();
      updateDeckChrome();

      state.ready = true;
      el.dataPill.classList.add("is-ready");
      $("span", el.dataPill).textContent = `卡库已就绪 · ${formatNumber(state.cards.length)}`;
      el.dataPill.title = `卡库更新于 ${prettyDate(meta.generatedAt)}`;
      el.loadingLine.classList.add("is-done");
      el.resultsGrid.setAttribute("aria-busy", "false");

      if (state.view === "favorites") renderFavorites();
      if (state.view === "deck") renderDeck();
      if (state.view === "banlist") {
        renderBanlist();
        updateBanCounts();
      }

      const hashId = cardIdFromHash();
      performSearch({ syncUrl: !hashId });
      if (hashId) openCardFromHash();
    } catch (error) {
      console.error("[Duel Codex] Failed to load card data:", error);
      state.ready = false;
      el.dataPill.classList.add("is-error");
      $("span", el.dataPill).textContent = "卡库载入失败";
      el.loadingLine.classList.add("is-done");
      el.resultsTitle.textContent = "卡库暂时无法载入";
      el.resultsSubtitle.textContent = "请检查 data 目录，或通过本地服务器重新打开页面。";
      el.resultsCount.textContent = "载入失败";
      el.resultsGrid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1">
          <div class="empty-sigil" aria-hidden="true">
            <svg viewBox="0 0 120 120"><path d="M60 8 108 60 60 112 12 60Z" fill="none" stroke="currentColor"/><path d="M32 60h56M60 32v56" stroke="currentColor"/></svg>
          </div>
          <h3>未能打开卡片档案</h3>
          <p>直接双击 HTML 文件时，浏览器会阻止读取本地数据。请运行 <code>start.bat</code> 或 <code>python server.py</code> 后再访问页面。</p>
          <div class="empty-actions"><button type="button" class="primary-button" data-retry>重新载入</button></div>
        </div>`;
      $("[data-retry]", el.resultsGrid).addEventListener("click", () => location.reload());
      showToast("卡库载入失败，请通过本地服务器打开", "error");
    }
  }

  async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
  }

  function prepareCards() {
    const featuredRank = new Map(state.meta.featured.map((id, index) => [id, index]));
    state.featured = [];

    for (const card of state.cards) {
      card._names = norm(
        unique([card.name, card.sc, card.en, card.jp, ...(card.alt || [])]).join(" ")
      );
      card._primaryLoose = loose(card.name);
      card._nameLoose = loose(
        unique([card.name, card.sc, card.en, card.jp, ...(card.alt || [])]).join(" ")
      );
      card._nameParts = unique([card.name, card.sc, card.en, card.jp, ...(card.alt || [])]).map(loose);
      card._desc = norm(`${card.desc || ""} ${card.pend || ""}`);
      card._descLoose = loose(card._desc);
      card._meta = norm(
        [KIND_LABELS[card.kind], ...(card.tags || []), card.attr, card.race, card.scale].join(" ")
      );
      card._metaLoose = loose(card._meta);
      card._hay = norm(
        [
          unique([card.name, card.sc, card.en, card.jp, ...(card.alt || [])]).join(" "),
          card.desc,
          card.pend,
          KIND_LABELS[card.kind],
          ...(card.tags || []),
          card.attr,
          card.race,
          card.id,
          card.cid,
        ].join(" ")
      );
      card._idStr = String(card.id);
      card._cidStr = String(card.cid);
      card._featured = featuredRank.has(card.id) ? featuredRank.get(card.id) : 9999;
      if (featuredRank.has(card.id)) state.featured.push(card);
      if (!state.cardById.has(card.id)) state.cardById.set(card.id, card);
    }
    state.featured.sort((a, b) => a._featured - b._featured);
    buildReferenceIndex();
  }

  function populateStaticCopy() {
    const counts = state.cards.reduce(
      (acc, card) => {
        acc[card.kind] += 1;
        return acc;
      },
      { monster: 0, spell: 0, trap: 0 }
    );
    const totalInline = $("[data-total-inline]");
    if (totalInline) totalInline.textContent = formatNumber(state.cards.length);
    const monsters = $("[data-stat-monsters]");
    const spells = $("[data-stat-spells]");
    const traps = $("[data-stat-traps]");
    if (monsters) monsters.textContent = formatNumber(counts.monster);
    if (spells) spells.textContent = formatNumber(counts.spell);
    if (traps) traps.textContent = formatNumber(counts.trap);

    el.footerDate.textContent = prettyDate(state.meta.generatedAt);
    el.banlistDate.textContent = `生效日期 ${state.meta.banlistDate || "—"}`;
    el.banlistSync.textContent = state.banlist?.date ? prettyDate(state.banlist.date) : "—";
  }

  /* ========================================================================
     Search & filtering
     ======================================================================== */

  function getQueryContext(query = state.query) {
    const q = norm(query);
    return {
      raw: query.trim(),
      q,
      loose: loose(query),
      tokens: q ? q.split(/\s+/).filter(Boolean) : [],
    };
  }

  function scoreCard(card, context) {
    if (!context.tokens.length) return { score: 0, match: "name" };
    const { q, loose: qLoose, tokens } = context;
    const asciiQuery = /^[a-z0-9 ]+$/.test(q);
    const idMatch = card._idStr === q || card._cidStr === q;

    const loosePhraseMatch =
      !asciiQuery &&
      Boolean(qLoose) &&
      (card._nameLoose.includes(qLoose) ||
        card._descLoose.includes(qLoose) ||
        card._metaLoose.includes(qLoose));

    const nameTokenMatch = tokens.every((token) => nameTokenIn(card._names, token));
    const descTokenMatch = tokens.every((token) => card._desc.includes(token));
    const metaTokenMatch = tokens.every((token) => card._meta.includes(token));
    const anyTokenMatch = tokens.every(
      (token) =>
        nameTokenIn(card._names, token) ||
        card._desc.includes(token) ||
        card._meta.includes(token) ||
        card._idStr === token ||
        card._cidStr === token
    );

    if (!idMatch && !loosePhraseMatch && !nameTokenMatch && !descTokenMatch && !metaTokenMatch && !anyTokenMatch) {
      return null;
    }

    let score = 0;
    let match = "other";

    if (idMatch) {
      score = 12000;
      match = "id";
    } else if (qLoose && card._primaryLoose === qLoose) {
      score = 10000;
      match = "name";
    } else if (qLoose && card._nameParts.some((part) => part === qLoose)) {
      score = 9000;
      match = "name";
    } else if (qLoose && card._primaryLoose.startsWith(qLoose)) {
      score = 7800;
      match = "name";
    } else if (qLoose && card._nameLoose.startsWith(qLoose)) {
      score = 7000;
      match = "name";
    } else if (!asciiQuery && qLoose && card._nameLoose.includes(qLoose)) {
      score = 6200;
      match = "name";
    } else if (nameTokenMatch) {
      score = 5200;
      match = "name";
    }

    if (match === "other") {
      if (
        !asciiQuery &&
        ((q && card._desc.includes(q)) || (qLoose && card._descLoose.includes(qLoose)))
      ) {
        score = 2600;
        match = "effect";
      } else if (descTokenMatch) {
        score = 2100;
        match = "effect";
      } else if (metaTokenMatch) {
        score = 1100;
        match = "meta";
      } else {
        // Tokens were found across different fields (for example one in the
        // name and one in the effect text). Keep the result, rank it low.
        score = 240;
        match = "other";
      }
    } else if (q && card._names.includes(q)) {
      score += 120;
    }

    // A compact name is usually a more useful match than a long alias soup.
    score += Math.max(0, 24 - Math.min(24, card._primaryLoose.length));
    return { score, match };
  }

  function nameTokenIn(haystack, token) {
    if (!/^[a-z0-9]+$/.test(token)) return haystack.includes(token);
    return includesAsciiWord(haystack, token);
  }

  function includesAsciiWord(haystack, token) {
    let index = haystack.indexOf(token);
    while (index !== -1) {
      const before = index === 0 ? "" : haystack[index - 1];
      const after = index + token.length >= haystack.length ? "" : haystack[index + token.length];
      if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true;
      index = haystack.indexOf(token, index + 1);
    }
    return false;
  }

  function passesFilters(card, filters = state.filters, kind = state.kind) {
    if (kind !== "all" && card.kind !== kind) return false;
    if (filters.attr && card.attr !== filters.attr) return false;
    if (filters.race && card.race !== filters.race) return false;
    if (filters.tag && !(card.tags || []).includes(filters.tag)) return false;

    if (filters.levelMin !== "" || filters.levelMax !== "") {
      if (card.lvl == null) return false;
      if (filters.levelMin !== "" && card.lvl < Number(filters.levelMin)) return false;
      if (filters.levelMax !== "" && card.lvl > Number(filters.levelMax)) return false;
    }
    if (filters.atkMin !== "" || filters.atkMax !== "") {
      if (card.atk == null) return false;
      if (filters.atkMin !== "" && card.atk < Number(filters.atkMin)) return false;
      if (filters.atkMax !== "" && card.atk > Number(filters.atkMax)) return false;
    }
    return true;
  }

  function collectResults(filters = state.filters, kind = state.kind, query = state.query, withSort = true) {
    const context = getQueryContext(query);
    const results = [];
    for (const card of state.cards) {
      if (!passesFilters(card, filters, kind)) continue;
      const score = scoreCard(card, context);
      if (!score) continue;
      card._score = score.score;
      card._match = score.match;
      results.push(card);
    }
    if (withSort) sortResults(results, context);
    return results;
  }

  function sortResults(results, context) {
    const textCollator = new Intl.Collator("zh-Hans-CN", { sensitivity: "base" });
    const nullBottom = (value) => (value == null ? Number.NEGATIVE_INFINITY : value);

    results.sort((a, b) => {
      if (state.sort === "atk") {
        return nullBottom(b.atk) - nullBottom(a.atk) || b._featured - a._featured || b.cid - a.cid;
      }
      if (state.sort === "def") {
        return nullBottom(b.def) - nullBottom(a.def) || b._featured - a._featured || b.cid - a.cid;
      }
      if (state.sort === "level") {
        return nullBottom(b.lvl) - nullBottom(a.lvl) || b._featured - a._featured || b.cid - a.cid;
      }
      if (state.sort === "name") {
        return textCollator.compare(a.name, b.name) || b.cid - a.cid;
      }

      if (context.tokens.length) {
        return b._score - a._score || a._featured - b._featured || b.cid - a.cid;
      }
      return a._featured - b._featured || b.cid - a.cid;
    });
  }

  function performSearch({ scroll = false, syncUrl = true } = {}) {
    if (!state.ready) return;
    state.query = el.searchInput.value.trim();
    const results = collectResults(state.filters, state.kind, state.query, true);
    state.results = results;
    state.visible = PAGE_SIZE;
    state.rendered = 0;
    updateSearchClear();

    updateArchiveHeading();
    renderActiveFilters();
    renderKindTabs();
    el.emptyState.hidden = true;
    el.resultsGrid.innerHTML = "";

    if (!results.length) {
      showEmptyArchive();
      updateLoadArea();
      if (syncUrl) syncUrlState();
      if (scroll) scrollToArchive();
      return;
    }

    appendResultCards(0, Math.min(state.visible, results.length));
    updateLoadArea();
    if (syncUrl) syncUrlState();
    if (scroll) scrollToArchive();
  }

  function updateArchiveHeading() {
    const total = state.results.length;
    const hasQuery = Boolean(state.query);
    const hasFilter = activeFilterCount(state.filters) > 0;
    const kindLabel = state.kind === "all" ? "" : KIND_LABELS[state.kind];

    let title = "热门卡片";
    let subtitle = "从传说王牌到最新收录，随心翻阅整座卡库。";
    if (hasQuery) {
      title = `「${truncate(state.query, 28)}」的检索结果`;
      subtitle = "卡名、效果文本与卡片密码均参与检索，结果按相关度排序。";
    } else if (hasFilter) {
      title = "筛选结果";
      subtitle = "按照属性、种族、等级与攻击力缩小你的检索范围。";
    } else if (kindLabel) {
      title = `${kindLabel}卡片`;
      subtitle = "翻阅这一类卡片，或继续使用筛选器缩小范围。";
    }

    el.resultsTitle.textContent = title;
    el.resultsSubtitle.textContent = subtitle;
    el.resultsCount.innerHTML = `共 <strong>${formatNumber(total)}</strong> 张`;
    if (hasQuery) {
      document.title = `${state.query} · 决斗图鉴`;
    } else {
      document.title = "决斗图鉴 · 游戏王卡片查询";
    }
  }

  function showEmptyArchive() {
    const message = state.query
      ? `没有找到与「${escapeHtml(truncate(state.query, 32))}」匹配的卡片。试试更短的关键词，或直接搜索卡片密码。`
      : "当前的筛选条件没有匹配到任何卡片。试着放宽等级、攻击力或类型条件。";
    $("h3", el.emptyState).textContent = state.query ? "没有找到这张卡" : "筛选条件过于严格";
    $("p", el.emptyState).textContent = message;
    el.emptyState.hidden = false;
  }

  function appendResultCards(start, end) {
    const fragment = document.createDocumentFragment();
    for (let index = start; index < end; index += 1) {
      fragment.appendChild(createCardTile(state.results[index], index));
    }
    el.resultsGrid.appendChild(fragment);
    state.rendered = end;
    el.resultsGrid.setAttribute("aria-busy", "false");
  }

  function loadMore() {
    if (state.rendered >= state.results.length) return;
    const start = state.rendered;
    const nextEnd = Math.min(state.visible + PAGE_SIZE, state.results.length);
    state.visible = nextEnd;
    appendResultCards(start, nextEnd);
    updateLoadArea();
  }

  function updateLoadArea() {
    const remaining = state.results.length - state.rendered;
    if (!state.results.length || remaining <= 0) {
      el.loadArea.hidden = true;
      return;
    }
    el.loadArea.hidden = false;
    el.loadMoreHint.textContent = `已显示 ${formatNumber(state.rendered)} / ${formatNumber(state.results.length)}`;
  }

  function updateSearchClear() {
    const hasText = el.searchInput.value.length > 0;
    el.searchClear.hidden = !hasText;
    el.searchForm.classList.toggle("has-query", hasText);
  }

  function updateKindTabs() {
    $$(".kind-tab").forEach((button) => {
      const isActive = button.dataset.kind === state.kind;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-selected", String(isActive));
    });
  }

  function renderKindTabs() {
    updateKindTabs();
  }

  function activeFilterCount(filters = state.filters) {
    return ["attr", "race", "tag"].filter((key) => Boolean(filters[key])).length +
      (filters.levelMin !== "" || filters.levelMax !== "" ? 1 : 0) +
      (filters.atkMin !== "" || filters.atkMax !== "" ? 1 : 0);
  }

  function renderActiveFilters() {
    const filters = state.filters;
    const count = activeFilterCount(filters);
    el.filterButton.classList.toggle("has-filters", count > 0);
    el.filterBadge.hidden = count === 0;
    el.filterBadge.textContent = String(count);

    const items = [];
    if (filters.attr) items.push({ key: "attr", label: "属性", value: filters.attr });
    if (filters.race) items.push({ key: "race", label: "种族", value: filters.race });
    if (filters.tag) items.push({ key: "tag", label: "类型", value: filters.tag });
    if (filters.levelMin !== "" || filters.levelMax !== "") {
      let value;
      if (filters.levelMin !== "" && filters.levelMax !== "") {
        value = `${filters.levelMin}–${filters.levelMax}`;
      } else if (filters.levelMin !== "") {
        value = `≥ ${filters.levelMin}`;
      } else {
        value = `≤ ${filters.levelMax}`;
      }
      items.push({ key: "level", label: "等级", value });
    }
    if (filters.atkMin !== "" || filters.atkMax !== "") {
      let value;
      if (filters.atkMin !== "" && filters.atkMax !== "") {
        value = `${formatNumber(Number(filters.atkMin))}–${formatNumber(Number(filters.atkMax))}`;
      } else if (filters.atkMin !== "") {
        value = `≥ ${formatNumber(Number(filters.atkMin))}`;
      } else {
        value = `≤ ${formatNumber(Number(filters.atkMax))}`;
      }
      items.push({ key: "atk", label: "攻击力", value });
    }

    if (!items.length) {
      el.activeFilters.hidden = true;
      el.activeFilters.innerHTML = "";
      return;
    }

    el.activeFilters.hidden = false;
    el.activeFilters.innerHTML = items
      .map(
        (item) => `<span class="active-filter">${escapeHtml(item.label)}
          <strong>${escapeHtml(item.value)}</strong>
          <button type="button" data-filter-remove="${item.key}" aria-label="移除${escapeHtml(item.label)}筛选">
            <svg aria-hidden="true"><use href="#i-close"/></svg>
          </button>
        </span>`
      )
      .join("") + `<button type="button" class="clear-filters" data-clear-filters>清除全部</button>`;
  }

  function clearFiltersAndSearch() {
    state.filters = emptyFilters();
    performSearch();
  }

  function resetAllSearch() {
    state.query = "";
    state.kind = "all";
    state.filters = emptyFilters();
    state.sort = "relevance";
    el.searchInput.value = "";
    el.sortSelect.value = "relevance";
    updateSearchClear();
    updateKindTabs();
    performSearch({ scroll: true });
  }

  function truncate(text, length) {
    const source = String(text || "");
    return source.length > length ? `${source.slice(0, length)}…` : source;
  }

  /* ========================================================================
     Card tile rendering
     ======================================================================== */

  function createCardTile(card, index) {
    const tile = document.createElement("article");
    const isFav = state.favorites.has(card.id);
    const levelLabel = card.link ? "连接" : card.rank ? "阶级" : "等级";
    const matchLabel =
      state.query && card._match === "effect"
        ? "效果匹配"
        : state.query && card._match === "meta"
          ? "字段匹配"
          : "";
    const tags = (card.tags || []).slice(0, 2);
    const metaLine = [];

    if (card.kind === "monster") {
      if (card.attr) {
        metaLine.push(
          `<span class="meta-item"><i class="attr-dot" data-attr="${escapeHtml(card.attr)}"></i>${escapeHtml(card.attr)}</span>`
        );
      }
      if (card.race) metaLine.push(`<span class="meta-item">${escapeHtml(card.race)}族</span>`);
      if (card.lvl != null) metaLine.push(`<span class="meta-item">${levelLabel} ${card.lvl}</span>`);
    } else {
      metaLine.push(`<span class="meta-item">${KIND_LABELS[card.kind]}卡</span>`);
      if (card.tags?.[0]) metaLine.push(`<span class="meta-item">${escapeHtml(card.tags[0])}</span>`);
    }

    const stats =
      card.kind === "monster"
        ? `<span class="card-stat attack"><small>ATK</small>${escapeHtml(card.atkText ?? "?")}</span>
           <span class="card-stat"><small>DEF</small>${escapeHtml(card.defText ?? "?")}</span>`
        : `<span class="card-stat spell-stat">${escapeHtml(card.tags?.[0] || KIND_LABELS[card.kind])}</span>`;

    const deckLimit = deckCopyLimit(card);
    const deckAddLabel = deckAddButtonText(card);

    tile.className = "card-tile";
    tile.dataset.id = String(card.id);
    tile.dataset.index = String(index);
    tile.style.setProperty("--i", String(index % PAGE_SIZE));
    tile.innerHTML = `
      <button type="button" class="card-hit" aria-label="查看 ${escapeHtml(card.name)} 的卡片详情"></button>
      <div class="card-art">
        <img src="${imageUrl(card, "thumb")}" alt="${escapeHtml(card.name)} 卡图" loading="${index < 8 ? "eager" : "lazy"}" decoding="async" referrerpolicy="no-referrer">
        <span class="kind-badge" data-kind="${card.kind}">${KIND_LABELS[card.kind]}</span>
        ${matchLabel ? `<span class="match-badge">${matchLabel}</span>` : ""}
        <button type="button" class="favorite-toggle${isFav ? " is-favorite" : ""}" data-fav-id="${card.id}" aria-label="${isFav ? "取消收藏" : "收藏"} ${escapeHtml(card.name)}" aria-pressed="${isFav}">
          <svg aria-hidden="true"><use href="#i-heart"/></svg>
        </button>
        <button type="button" class="deck-add-toggle${deckTotal ? " has-cards" : ""}${deckLimit === 0 ? " is-banned" : ""}" data-deck-add="${card.id}" aria-label="${escapeHtml(deckAddLabel)}" title="${escapeHtml(deckAddLabel)}">
          <svg aria-hidden="true"><use href="#i-plus"/></svg>
        </button>
      </div>
      <div class="card-info">
        <h3 class="card-name">${highlightName(card.name)}</h3>
        <div class="card-meta-line">${metaLine.join('<i class="sep"></i>')}</div>
        <div class="card-stats">
          ${stats}
          <div class="card-tags-mini">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
        </div>
      </div>`;
    attachImageFallback($("img", tile), $(".card-art", tile));
    return tile;
  }

  function attachImageFallback(img, container) {
    if (!img) return;
    img.addEventListener(
      "error",
      () => {
        if (img.dataset.fallback === "1") {
          container.classList.add("is-missing");
          img.remove();
          return;
        }
        img.dataset.fallback = "1";
        img.src = "assets/card-back.svg";
        container.classList.add("has-fallback");
      },
      { once: false }
    );
  }

  function imageUrl(card, size = "thumb") {
    if (!card) return "assets/card-back.svg";
    if (size === "thumb") {
      return `${CDN_BASE}/${card.id}.webp!/format/webp/fw/300/quality/82`;
    }
    return `${CDN_BASE}/${card.id}.webp!/format/webp/fw/600/quality/92`;
  }

  function highlightName(name) {
    const text = String(name ?? "");
    const query = state.query.trim();
    if (!query) return escapeHtml(text);

    const tokens = query
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .sort((a, b) => b.length - a.length);
    if (!tokens.length) return escapeHtml(text);

    let pattern;
    try {
      pattern = new RegExp(`(${tokens.join("|")})`, "gi");
    } catch {
      return escapeHtml(text);
    }

    let result = "";
    let lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      result += escapeHtml(text.slice(lastIndex, match.index));
      result += `<mark>${escapeHtml(match[0])}</mark>`;
      lastIndex = match.index + match[0].length;
    }
    result += escapeHtml(text.slice(lastIndex));
    return result;
  }

  /* ========================================================================
     Hero
     ======================================================================== */

  function renderHero() {
    if (!state.featured.length) return;
    const day = Math.floor(Date.now() / 86400000);
    const card = state.featured[day % state.featured.length];
    state.heroCard = card;
    el.heroCardName.textContent = card.name;
    el.heroCardMeta.textContent = [card.attr, card.race, KIND_LABELS[card.kind]].filter(Boolean).join(" · ");
    el.heroCardId.textContent = `#${card.id}`;
    el.heroCardImage.src = imageUrl(card, "large");
    el.heroCardImage.alt = "";
    el.heroCardWrap.dataset.id = String(card.id);
    el.heroCardWrap.setAttribute("role", "button");
    el.heroCardWrap.setAttribute("tabindex", "0");
    el.heroCardWrap.setAttribute("aria-label", `查看今日推荐：${card.name}`);
    el.heroCardImage.addEventListener("error", () => {
      el.heroCardImage.src = "assets/card-back.svg";
    });
  }

  function setupHeroTilt() {
    if (bgHeroTiltBound) return;
    bgHeroTiltBound = true;
    if (reduceMotion || !window.matchMedia("(pointer: fine)").matches) return;
    const card = el.heroCard;
    const wrap = el.heroCardWrap;
    if (!card || !wrap) return;

    wrap.addEventListener("pointermove", (event) => {
      const rect = wrap.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      const ry = -13 + px * 19;
      const rx = 4 - py * 12;
      card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      card.style.animationPlayState = "paused";
    });
    wrap.addEventListener("pointerleave", () => {
      card.style.setProperty("--ry", "-13deg");
      card.style.setProperty("--rx", "4deg");
      card.style.animationPlayState = "running";
    });
  }

  /* ========================================================================
     Search events
     ======================================================================== */

  function bindSearchEvents() {
    el.searchInput.addEventListener("input", () => {
      updateSearchClear();
      state.query = el.searchInput.value.trim();
      updateArchiveHeadingIfReady();
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        performSearch({ scroll: false });
      }, 190);
    });

    el.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      window.clearTimeout(searchTimer);
      performSearch({ scroll: true });
    });

    el.searchClear.addEventListener("click", () => {
      el.searchInput.value = "";
      updateSearchClear();
      window.clearTimeout(searchTimer);
      performSearch({ scroll: true });
      el.searchInput.focus();
    });

    $$("[data-quick-search]").forEach((button) => {
      button.addEventListener("click", () => {
        setView("search");
        el.searchInput.value = button.dataset.quickSearch;
        updateSearchClear();
        state.query = button.dataset.quickSearch;
        window.clearTimeout(searchTimer);
        performSearch({ scroll: true });
      });
    });

    $$(".kind-tab").forEach((button) => {
      button.addEventListener("click", () => {
        const nextKind = button.dataset.kind;
        if (nextKind === state.kind) return;
        state.kind = nextKind;
        if (
          state.filters.tag &&
          nextKind !== "all" &&
          state.meta?.tagGroups?.[nextKind] &&
          !state.meta.tagGroups[nextKind].includes(state.filters.tag)
        ) {
          state.filters.tag = "";
        }
        updateKindTabs();
        performSearch();
      });
    });

    el.sortSelect.addEventListener("change", () => {
      state.sort = el.sortSelect.value;
      performSearch();
    });

    el.loadMoreButton.addEventListener("click", loadMore);

    el.resultsGrid.addEventListener("click", handleCardClick);
    el.favoritesGrid.addEventListener("click", handleCardClick);

    el.archive.addEventListener("click", (event) => {
      const removeButton = event.target.closest("[data-filter-remove]");
      if (removeButton) {
        removeFilterGroup(removeButton.dataset.filterRemove);
        return;
      }
      if (event.target.closest("[data-clear-filters]")) {
        clearFiltersAndSearch();
      }
    });
    el.emptyState.addEventListener("click", (event) => {
      if (event.target.closest("[data-clear-all]")) resetAllSearch();
    });

    el.randomButton.addEventListener("click", () => {
      if (!state.ready) return;
      const card = state.cards[Math.floor(Math.random() * state.cards.length)];
      if (!card) return;
      const context = state.results.some((item) => item.id === card.id) ? state.results : [card];
      openDetail(card.id, context);
    });

    if (el.heroCardWrap) {
      el.heroCardWrap.addEventListener("click", () => {
        if (state.heroCard) openDetail(state.heroCard.id, state.featured);
      });
      el.heroCardWrap.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (state.heroCard) openDetail(state.heroCard.id, state.featured);
        }
      });
    }
  }

  function updateArchiveHeadingIfReady() {
    if (state.ready) updateArchiveHeading();
  }

  function handleCardClick(event) {
    const deckAdd = event.target.closest("[data-deck-add]");
    if (deckAdd) {
      event.stopPropagation();
      addCardToDeck(Number(deckAdd.dataset.deckAdd));
      return;
    }
    const favorite = event.target.closest("[data-fav-id]");
    if (favorite) {
      event.stopPropagation();
      toggleFavorite(Number(favorite.dataset.favId));
      return;
    }
    const tile = event.target.closest(".card-tile");
    if (!tile) return;
    openFromTile(tile);
  }

  function openFromTile(tile) {
    const id = Number(tile.dataset.id);
    if (!id) return;
    const context = state.view === "favorites"
      ? [...state.favorites].reverse().map((favId) => state.cardById.get(favId)).filter(Boolean)
      : state.results;
    openDetail(id, context);
  }

  /* ========================================================================
     Filter drawer
     ======================================================================== */

  function bindFilterEvents() {
    el.filterButton.addEventListener("click", openFilters);
    el.filterClose.addEventListener("click", closeFilters);
    el.filterOverlay.addEventListener("click", closeFilters);
    el.filterApply.addEventListener("click", applyFilters);
    el.filterReset.addEventListener("click", resetDraftFilters);

    el.filterDrawer.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-filter-chip]");
      if (chip) {
        const group = chip.dataset.filterGroup;
        state.draft[group] = chip.dataset.value || "";
        renderFilterChips();
        updateFilterPreview();
        return;
      }
      const clear = event.target.closest("[data-clear-group]");
      if (clear) {
        state.draft[clear.dataset.clearGroup] = "";
        renderFilterChips();
        updateFilterPreview();
      }
    });

    [el.levelMin, el.levelMax, el.atkMin, el.atkMax].forEach((input) => {
      input.addEventListener("input", () => {
        syncDraftNumbers();
        window.clearTimeout(previewTimer);
        previewTimer = window.setTimeout(updateFilterPreview, 90);
      });
      input.addEventListener("change", () => {
        syncDraftNumbers();
        updateFilterPreview();
      });
    });
  }

  function openFilters() {
    if (!state.ready) return;
    window.clearTimeout(filterCloseTimer);
    state.draft = { ...state.filters };
    el.levelMin.value = state.draft.levelMin;
    el.levelMax.value = state.draft.levelMax;
    el.atkMin.value = state.draft.atkMin;
    el.atkMax.value = state.draft.atkMax;
    renderFilterChips();
    syncFilterControls();
    previousFocus = document.activeElement;
    el.filterOverlay.hidden = false;
    el.filterDrawer.hidden = false;
    el.filterButton.setAttribute("aria-expanded", "true");
    setBodyLock("filter", true);
    updatePageInert();
    updateFilterPreview();
    requestAnimationFrame(() => {
      el.filterOverlay.classList.add("is-open");
      el.filterDrawer.classList.add("is-open");
      el.filterClose.focus({ preventScroll: true });
    });
  }

  function closeFilters() {
    if (el.filterDrawer.hidden) return;
    el.filterOverlay.classList.remove("is-open");
    el.filterDrawer.classList.remove("is-open");
    el.filterButton.setAttribute("aria-expanded", "false");
    window.clearTimeout(filterCloseTimer);
    filterCloseTimer = window.setTimeout(() => {
      el.filterOverlay.hidden = true;
      el.filterDrawer.hidden = true;
      setBodyLock("filter", false);
      updatePageInert();
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    }, reduceMotion ? 0 : 260);
  }

  function renderFilterChips() {
    const filters = state.draft;
    el.attrChips.innerHTML = [
      chipMarkup("attr", "", "不限", filters.attr === ""),
      ...(state.meta?.attributes || []).map((attr) =>
        `<button type="button" class="chip${filters.attr === attr ? " is-active" : ""}" data-filter-chip="attr" data-filter-group="attr" data-value="${escapeHtml(attr)}">
          <i class="attr-dot" data-attr="${escapeHtml(attr)}"></i>${escapeHtml(attr)}
        </button>`
      ),
    ].join("");

    el.raceChips.innerHTML = [
      chipMarkup("race", "", "不限", filters.race === ""),
      ...(state.meta?.races || []).map((race) =>
        chipMarkup("race", race, race, filters.race === race, "race")
      ),
    ].join("");

    const groups = state.meta?.tagGroups || {};
    let tags;
    if (state.kind === "all") {
      tags = [...new Set([...(groups.monster || []), ...(groups.spell || []), ...(groups.trap || [])])];
    } else {
      tags = groups[state.kind] || [];
    }
    el.tagChips.innerHTML = [
      chipMarkup("tag", "", "不限", filters.tag === ""),
      ...tags.map((tag) => chipMarkup("tag", tag, tag, filters.tag === tag, "tag")),
    ].join("");

    $$(".mini-clear", el.filterDrawer).forEach((button) => {
      const group = button.dataset.clearGroup;
      button.hidden = !filters[group];
    });
    syncFilterControls();
  }

  function chipMarkup(group, value, label, active, className = "") {
    return `<button type="button" class="chip ${className}${active ? " is-active" : ""}${value === "" ? " chip-none" : ""}" data-filter-chip="${group}" data-filter-group="${group}" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
  }

  function syncFilterControls() {
    el.levelMin.value = state.draft.levelMin;
    el.levelMax.value = state.draft.levelMax;
    el.atkMin.value = state.draft.atkMin;
    el.atkMax.value = state.draft.atkMax;
  }

  function syncDraftNumbers() {
    state.draft.levelMin = el.levelMin.value;
    state.draft.levelMax = el.levelMax.value;
    state.draft.atkMin = normalizeNumberInput(el.atkMin.value);
    state.draft.atkMax = normalizeNumberInput(el.atkMax.value);
  }

  function normalizeNumberInput(value) {
    if (value === "") return "";
    const number = Math.max(0, Math.min(5000, Math.round(Number(value))));
    return Number.isFinite(number) ? String(number) : "";
  }

  function updateFilterPreview() {
    if (el.filterDrawer.hidden) return;
    if (!state.ready) {
      el.filterPreviewCount.textContent = "—";
      return;
    }
    const count = countFiltered(state.draft);
    el.filterPreviewCount.textContent = formatNumber(count);
  }

  function countFiltered(filters) {
    const context = getQueryContext();
    const normalized = normalizedRanges(filters);
    let count = 0;
    for (const card of state.cards) {
      if (!passesFilters(card, normalized, state.kind)) continue;
      if (context.tokens.length && !scoreCard(card, context)) continue;
      count += 1;
    }
    return count;
  }

  function normalizedRanges(filters) {
    const copy = { ...filters };
    if (copy.levelMin !== "" && copy.levelMax !== "" && Number(copy.levelMin) > Number(copy.levelMax)) {
      [copy.levelMin, copy.levelMax] = [copy.levelMax, copy.levelMin];
    }
    if (copy.atkMin !== "" && copy.atkMax !== "" && Number(copy.atkMin) > Number(copy.atkMax)) {
      [copy.atkMin, copy.atkMax] = [copy.atkMax, copy.atkMin];
    }
    return copy;
  }

  function resetDraftFilters() {
    state.draft = emptyFilters();
    renderFilterChips();
    updateFilterPreview();
  }

  function applyFilters() {
    syncDraftNumbers();
    state.filters = normalizedRanges(state.draft);
    closeFilters();
    performSearch();
  }

  function removeFilterGroup(key) {
    if (key === "level") {
      state.filters.levelMin = "";
      state.filters.levelMax = "";
    } else if (key === "atk") {
      state.filters.atkMin = "";
      state.filters.atkMax = "";
    } else {
      state.filters[key] = "";
    }
    performSearch();
  }

  /* ========================================================================
     Card detail modal
     ======================================================================== */

  function bindDetailEvents() {
    el.detailClose.addEventListener("click", closeDetail);
    $$("[data-close-detail]").forEach((node) => node.addEventListener("click", closeDetail));
    el.prevCard.addEventListener("click", () => navigateDetail(-1));
    el.nextCard.addEventListener("click", () => navigateDetail(1));
    el.detailFavorite.addEventListener("click", () => {
      if (state.currentDetail) toggleFavorite(state.currentDetail.id);
    });
    el.detailDeckAdd.addEventListener("click", () => {
      if (state.currentDetail) addCardToDeck(state.currentDetail.id, autoDeckZone(state.currentDetail));
    });
    el.detailDeckSide.addEventListener("click", () => {
      if (state.currentDetail) addCardToDeck(state.currentDetail.id, "side");
    });
    el.detailSupportBody.addEventListener("click", handleSupportClick);
    el.detailCopy.addEventListener("click", async () => {
      if (!state.currentDetail) return;
      const ok = await copyText(String(state.currentDetail.id));
      showToast(ok ? `已复制卡片密码 ${state.currentDetail.id}` : "复制失败，请手动选择密码", ok ? "info" : "error");
    });
    el.detailShare.addEventListener("click", shareCurrentCard);
  }

  function openDetail(id, contextList) {
    const card = state.cardById.get(Number(id));
    if (!card) {
      showToast("没有找到这张卡片", "error");
      return;
    }
    window.clearTimeout(detailCloseTimer);
    let list = Array.isArray(contextList) && contextList.length ? contextList : state.results;
    if (!list.some((item) => item.id === card.id)) list = [card];
    const index = list.findIndex((item) => item.id === card.id);

    if (!state.detailOpen) previousFocus = document.activeElement;
    state.currentDetail = card;
    state.detailList = list;
    state.detailIndex = index;
    fillDetail(card, list, index);

    const firstOpen = !state.detailOpen;
    state.detailOpen = true;
    el.cardModal.hidden = false;
    el.cardModal.classList.remove("is-closing");
    el.cardModal.classList.add("is-open");
    setBodyLock("detail", true);
    updatePageInert();
    syncUrlState();
    if (firstOpen) {
      requestAnimationFrame(() => el.detailClose.focus({ preventScroll: true }));
    }
    el.detailContent.scrollTop = 0;
  }

  function fillDetail(card, list, index) {
    const activeFav = state.favorites.has(card.id);
    el.detailCard.style.backgroundImage = `url("${imageUrl(card, "thumb")}")`;
    el.detailCard.style.backgroundSize = "cover";
    el.detailCard.style.backgroundPosition = "center";
    el.detailImage.src = imageUrl(card, "large");
    el.detailImage.alt = `${card.name} 卡图`;
    el.detailImage.onerror = () => {
      el.detailImage.onerror = null;
      el.detailImage.src = "assets/card-back.svg";
    };
    el.detailName.textContent = card.name;
    el.detailPassword.textContent = `#${card.id}`;

    const subnames = [];
    if (card.sc) subnames.push(`官方简中 · ${card.sc}`);
    if (card.en) subnames.push(card.en);
    if (card.jp) subnames.push(card.jp);
    el.detailSubnames.innerHTML = subnames.length
      ? subnames.map((name) => `<span>${escapeHtml(name)}</span>`).join("")
      : `<span>${KIND_EN[card.kind]} · ${escapeHtml(card.race || "—")}</span>`;

    const badgeHtml = [`<span class="detail-badge accent">${KIND_LABELS[card.kind]}</span>`];
    if (isExtraDeckCard(card)) badgeHtml.push(`<span class="detail-badge accent">额外卡组</span>`);
    for (const tag of card.tags || []) {
      badgeHtml.push(`<span class="detail-badge">${escapeHtml(tag)}</span>`);
    }
    if (card.attr) badgeHtml.push(`<span class="detail-badge">${escapeHtml(card.attr)}属性</span>`);
    if (card.race) badgeHtml.push(`<span class="detail-badge">${escapeHtml(card.race)}族</span>`);
    if (card.scale != null) badgeHtml.push(`<span class="detail-badge accent">灵摆刻度 ${card.scale}</span>`);
    if (card.link && card.markers) {
      badgeHtml.push(`<span class="detail-badge accent">${escapeHtml(card.markers)}</span>`);
    }
    el.detailBadges.innerHTML = badgeHtml.join("");
    updateDetailDeckStrip();

    if (card.ban) {
      el.detailBan.hidden = false;
      el.detailBan.className = `ban-badge ${card.ban}`;
      el.detailBan.textContent = `OCG 简中 · ${BAN_LABELS[card.ban]}`;
    } else {
      el.detailBan.hidden = true;
      el.detailBan.className = "ban-badge";
      el.detailBan.textContent = "";
    }

    if (card.kind === "monster") {
      const statLabel = card.link ? "LINK" : card.rank ? "RANK" : "LEVEL";
      const statCn = card.link ? "连接" : card.rank ? "阶级" : "等级";
      el.detailStats.hidden = false;
      el.detailStats.innerHTML = `
        <div class="detail-stat is-attack"><small>ATK · 攻击力</small><strong>${escapeHtml(card.atkText ?? "?")}</strong></div>
        <div class="detail-stat"><small>DEF · 守备力</small><strong>${escapeHtml(card.defText ?? "?")}</strong></div>
        <div class="detail-stat${card.link ? " is-link" : ""}"><small>${statLabel} · ${statCn}</small><strong>${card.lvl ?? "—"}${card.link ? `<em>LINK</em>` : ""}</strong></div>`;
    } else {
      el.detailStats.hidden = true;
      el.detailStats.innerHTML = "";
    }

    el.detailEffectBlock.hidden = !card.desc;
    el.detailEffect.innerHTML = formatEffect(card.desc || "");
    el.detailPendBlock.hidden = !card.pend;
    el.detailPend.innerHTML = formatEffect(card.pend || "");
    renderSupportSection(card);

    const facts = [];
    facts.push(["卡片种类", [KIND_LABELS[card.kind], ...(card.tags || [])].join(" · ")]);
    facts.push(["所在区域", isExtraDeckCard(card) ? "额外卡组" : "主卡组"]);
    if (card.attr) facts.push(["属性", card.attr]);
    if (card.race) facts.push(["种族", card.race]);
    if (card.lvl != null) {
      const label = card.link ? "连接" : card.rank ? "阶级" : "等级";
      facts.push([label, String(card.lvl)]);
    }
    if (card.scale != null) facts.push(["灵摆刻度", String(card.scale)]);
    if (card.link && card.markers) facts.push(["连接标记", card.markers]);
    if (card.sc) facts.push(["官方简中名", card.sc]);
    if (card.en) facts.push(["英文名", card.en]);
    if (card.jp) facts.push(["日文名", card.jp]);
    facts.push(["卡片密码", String(card.id), true]);
    facts.push(["数据库编号", String(card.cid), true]);
    facts.push([
      "OCG 简中禁限",
      card.ban ? BAN_LABELS[card.ban] : "无限制",
      false,
      card.ban ? "ban" : "",
    ]);

    el.detailFacts.innerHTML = facts
      .map(
        ([label, value, mono, extra]) => `<div class="fact"><dt>${escapeHtml(label)}</dt><dd class="${mono ? "mono " : ""}${extra || ""}">${escapeHtml(value)}</dd></div>`
      )
      .join("");

    el.detailFavorite.classList.toggle("is-favorite", activeFav);
    el.detailFavorite.setAttribute("aria-pressed", String(activeFav));
    $("span", el.detailFavorite).textContent = activeFav ? "已收藏" : "收藏";
    el.detailExternal.href = `https://ygocdb.com/card/${card.id}`;
    el.detailPosition.textContent = `${formatNumber(index + 1)} / ${formatNumber(list.length)}`;
    el.prevCard.disabled = index <= 0;
    el.nextCard.disabled = index >= list.length - 1;
    document.title = `${card.name} · 决斗图鉴`;
  }

  function navigateDetail(delta) {
    if (!state.detailOpen) return;
    const nextIndex = state.detailIndex + delta;
    if (nextIndex < 0 || nextIndex >= state.detailList.length) return;
    openDetail(state.detailList[nextIndex].id, state.detailList);
  }

  function closeDetail() {
    if (!state.detailOpen) return;
    state.detailOpen = false;
    el.cardModal.classList.add("is-closing");
    el.cardModal.classList.remove("is-open");
    setBodyLock("detail", false);
    window.clearTimeout(detailCloseTimer);
    detailCloseTimer = window.setTimeout(() => {
      el.cardModal.hidden = true;
      el.cardModal.classList.remove("is-closing");
      state.currentDetail = null;
      document.title = state.query ? `${state.query} · 决斗图鉴` : "决斗图鉴 · 游戏王卡片查询";
      syncUrlState();
      updatePageInert();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      } else if (state.view === "deck") {
        el.deckBoard.focus({ preventScroll: true });
      }
    }, reduceMotion ? 0 : 220);
  }

  function cardIdFromHash() {
    const match = location.hash.match(/^#card\/(\d+)$/);
    if (!match) return null;
    const id = Number(match[1]);
    return state.cardById.has(id) ? id : null;
  }

  function openCardFromHash() {
    const id = cardIdFromHash();
    if (!id) return;
    const card = state.cardById.get(id);
    openDetail(id, state.results.some((item) => item.id === id) ? state.results : [card]);
  }

  async function shareCurrentCard() {
    if (!state.currentDetail) return;
    const card = state.currentDetail;
    const url = `${location.origin}${location.pathname}${location.search}#card/${card.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${card.name} · 决斗图鉴`, text: `${card.name}｜游戏王卡片资料`, url });
        return;
      } catch (error) {
        if (error?.name === "AbortError") return;
      }
    }
    const ok = await copyText(url);
    showToast(ok ? "卡片链接已复制" : "分享失败，请复制地址栏链接", ok ? "info" : "error");
  }

  /* ========================================================================
     Card support / dispatch network
     ======================================================================== */

  function buildReferenceIndex() {
    referenceIndex = new Map();
    state.supportCache.clear();
    for (const card of state.cards) {
      for (const text of [card.desc, card.pend]) {
        if (!text) continue;
        for (const match of text.matchAll(/「([^」\n]{1,80})」/g)) {
          const key = loose(match[1]);
          if (!key) continue;
          let list = referenceIndex.get(key);
          if (!list) {
            list = [];
            referenceIndex.set(key, list);
          }
          if (list[list.length - 1] !== card) list.push(card);
        }
      }
    }
  }

  function supportNames(card) {
    return new Set(
      unique([card.name, card.sc, card.en, card.jp, ...(card.alt || [])])
        .map(loose)
        .filter(Boolean)
    );
  }

  function ensureGenericAccessIndex() {
    if (!genericAccessRecords) genericAccessRecords = buildGenericAccessIndex();
    return genericAccessRecords;
  }

  function buildGenericAccessIndex() {
    const records = [];
    const seen = new Set();
    for (const card of state.cards) {
      for (const text of [card.desc, card.pend]) {
        if (!text) continue;
        for (const unit of supportUnits(text)) {
          for (const method of GENERIC_ACCESS_METHODS) {
            for (const match of unit.matchAll(method.regex)) {
              const record = extractGenericAccessRecord(card, unit, method.key, match.index);
              if (!record) continue;
              const key = `${card.id}|${record.method}|${record.label}`;
              if (seen.has(key)) continue;
              seen.add(key);
              records.push(record);
            }
          }
        }
      }
    }
    return records;
  }

  function extractGenericAccessRecord(card, unit, method, verbIndex) {
    const before = unit.slice(0, verbIndex);
    let start = -1;
    for (const match of before.matchAll(/把|将|选择|选/g)) start = match.index;
    if (start < 0) return null;
    const phrase = before.slice(start).trim();
    if (phrase.length < 2 || phrase.length > 100) return null;
    if (/(为对象|作为|当作|素材|给对方观看|给对方确认|给对方展示|不能|不可)/.test(phrase)) {
      return null;
    }
    if (method !== "grave" && /(解放|除外|送去墓地|送入墓地|丢弃|返回|回到)/.test(phrase)) {
      return null;
    }
    if (method === "grave" && /(解放|当作|作为|素材|丢弃|除外|返回|回到)/.test(phrase)) {
      return null;
    }
    const source = `${before.slice(Math.max(0, start - 48), start)} ${phrase}`;
    if (!/(卡组|额外卡组|手卡|手牌|墓地|除外)/.test(source)) return null;
    if (method === "set" && /放置/.test(phrase) && !/盖放|里侧/.test(phrase)) return null;
    if (method === "place" && /盖放|覆盖|里侧/.test(phrase)) return null;
    if (method === "place" || method === "set") {
      const destination = unit.slice(verbIndex, verbIndex + 30);
      if (!/(场上|怪兽区域|魔法.{0,5}陷阱.{0,5}区域|灵摆区域|连接区域)/.test(destination)) {
        return null;
      }
    }

    const quoteInfo = parseGenericQuoteInfo(phrase);
    if (quoteInfo.hasSpecific) return null;
    const criteria = parseGenericCriteria(phrase, quoteInfo);
    if (!criteria) return null;
    return {
      card,
      method,
      excerpt: supportExcerpt(unit),
      ...criteria,
    };
  }

  function parseGenericQuoteInfo(phrase) {
    const info = { fields: [], mentioned: [], exclusions: [], hasSpecific: false };
    for (const match of phrase.matchAll(/「([^」\n]{1,80})」/g)) {
      const value = loose(match[1]);
      const after = phrase.slice(match.index + match[0].length).replace(/^\s+/, "");
      const before = phrase.slice(0, match.index);
      if (/^(以外|之外)/.test(after)) {
        info.exclusions.push(value);
        continue;
      }
      if (/^(的卡名记述|卡名记述)/.test(after) || /有$/.test(before)) {
        info.mentioned.push({ value, label: `有「${match[1]}」卡名记述` });
        continue;
      }
      const suffixMatch = after.match(
        /^((?:融合|同调|超量|连接|仪式|灵摆|通常|效果|特殊召唤|调整)\s*)?(怪兽|魔法卡|陷阱卡|魔法|陷阱|卡)/
      );
      if (!suffixMatch) {
        info.hasSpecific = true;
        continue;
      }
      const suffix = suffixMatch[0].replace(/\s+/g, "");
      const tag = suffixMatch[1] ? suffixMatch[1].replace(/\s+/g, "") : "";
      const kind = suffix.includes("魔法")
        ? "spell"
        : suffix.includes("陷阱")
          ? "trap"
          : suffix.includes("怪兽")
            ? "monster"
            : null;
      info.fields.push({
        value,
        label: `「${match[1]}」${suffix}`,
        suffix,
        tag,
        kind,
      });
    }
    return info;
  }

  function parseGenericCriteria(phrase, quoteInfo) {
    const attributes = (state.meta.attributes || []).filter((attr) => phrase.includes(`${attr}属性`));
    const races = extractRaces(phrase);
    const levels = [];
    for (const match of phrase.matchAll(/([0-9]{1,2}|[一二三四五六七八九十]{1,2})星(以下|以上)?/g)) {
      const value = parseSmallNumber(match[1]);
      if (!value) continue;
      levels.push({
        value,
        op: match[2] === "以下" ? "lte" : match[2] === "以上" ? "gte" : "eq",
      });
    }
    for (const match of phrase.matchAll(/等级\s*([0-9]{1,2})(以下|以上)?/g)) {
      levels.push({
        value: Number(match[1]),
        op: match[2] === "以下" ? "lte" : match[2] === "以上" ? "gte" : "eq",
      });
    }

    const stats = [];
    for (const match of phrase.matchAll(/(攻击力|守备力)\s*(\d{1,5}|\?)(以上|以下)?/g)) {
      if (match[2] === "?") continue;
      stats.push({
        key: match[1] === "攻击力" ? "atk" : "def",
        value: Number(match[2]),
        op: match[3] === "以上" ? "gte" : match[3] === "以下" ? "lte" : "eq",
      });
    }
    if (/合计|最多到/.test(phrase)) return null;

    const tuner = /调整以外/.test(phrase) ? false : /调整/.test(phrase) ? true : null;
    const tags = new Set();
    const excludedTags = new Set();
    const allTags = new Set([
      ...(state.meta.tagGroups?.monster || []),
      ...(state.meta.tagGroups?.spell || []),
      ...(state.meta.tagGroups?.trap || []),
    ]);
    for (const tag of allTags) {
      if (tag === "调整") continue;
      const token = `${tag}怪兽`;
      if (phrase.includes(`${token}以外`)) {
        excludedTags.add(tag);
      } else if (phrase.includes(token)) {
        tags.add(tag);
      }
    }
    const kinds = new Set();
    if (/魔法卡|魔法(?!师)/.test(phrase)) kinds.add("spell");
    if (/陷阱卡|陷阱/.test(phrase)) kinds.add("trap");
    if (/怪兽/.test(phrase)) kinds.add("monster");
    for (const field of quoteInfo.fields) {
      if (field.kind) kinds.add(field.kind);
    }
    if (
      !kinds.size &&
      (attributes.length || races.length || levels.length || stats.length || tuner !== null || tags.size)
    ) {
      kinds.add("monster");
    }

    if (
      !attributes.length &&
      !races.length &&
      !levels.length &&
      !stats.length &&
      tuner === null &&
      !tags.size &&
      !excludedTags.size &&
      !quoteInfo.fields.length &&
      !quoteInfo.mentioned.length
    ) {
      return null;
    }

    return {
      attributes,
      races,
      levels,
      stats,
      tuner,
      tags: [...tags],
      excludedTags: [...excludedTags],
      kinds: [...kinds],
      fields: quoteInfo.fields,
      mentioned: quoteInfo.mentioned,
      exclusions: quoteInfo.exclusions,
      label: genericCriteriaLabel({
        attributes,
        races,
        levels,
        stats,
        tuner,
        tags: [...tags],
        excludedTags: [...excludedTags],
        kinds: [...kinds],
        fields: quoteInfo.fields,
        mentioned: quoteInfo.mentioned,
      }),
    };
  }

  function extractRaces(phrase) {
    const races = [...(state.meta.races || [])].sort((a, b) => b.length - a.length);
    const pattern = new RegExp(`(${races.join("|")})族`, "g");
    const found = new Set();
    for (const match of phrase.matchAll(pattern)) found.add(match[1]);
    return [...found];
  }

  function genericCriteriaLabel(criteria) {
    const parts = [];
    if (criteria.attributes.length) {
      parts.push(criteria.attributes.map((attr) => `${attr}属性`).join("或"));
    }
    if (criteria.races.length) {
      parts.push(criteria.races.map((race) => `${race}族`).join("或"));
    }
    if (criteria.levels.length) {
      parts.push(criteria.levels.map(levelText).join("或"));
    }
    if (criteria.stats?.length) {
      parts.push(criteria.stats.map(statText).join(" · "));
    }
    const typeWords = [];
    if (criteria.tuner === true) typeWords.push("调整");
    if (criteria.tuner === false) typeWords.push("非调整");
    for (const tag of criteria.tags) typeWords.push(tag);
    for (const tag of criteria.excludedTags || []) parts.push(`${tag}怪兽以外`);
    if (criteria.fields.length) {
      parts.push(criteria.fields.map((field) => field.label).join("或"));
    } else {
      if (typeWords.length) {
        parts.push(`${typeWords.join("·")}怪兽`);
      } else if (criteria.kinds.includes("monster") && !(criteria.excludedTags || []).length) {
        parts.push("怪兽");
      }
      if (!parts.includes("怪兽") && !typeWords.length) {
        if (criteria.kinds.includes("spell") && criteria.kinds.includes("trap")) {
          parts.push("魔法·陷阱卡");
        } else if (criteria.kinds.includes("spell")) {
          parts.push("魔法卡");
        } else if (criteria.kinds.includes("trap")) {
          parts.push("陷阱卡");
        }
      }
    }
    if (criteria.mentioned.length) {
      parts.push(criteria.mentioned.map((field) => field.label).join("或"));
      if (!criteria.fields.length) {
        if (criteria.kinds.length === 1 && criteria.kinds[0] === "spell") parts.push("魔法卡");
        if (criteria.kinds.length === 1 && criteria.kinds[0] === "trap") parts.push("陷阱卡");
        if (criteria.kinds.length === 1 && criteria.kinds[0] === "monster") parts.push("怪兽");
      }
    }
    return unique(parts).join(" · ");
  }

  function levelText(level) {
    return `${level.value}星${level.op === "lte" ? "以下" : level.op === "gte" ? "以上" : ""}`;
  }

  function statText(stat) {
    return `${stat.key === "atk" ? "攻击力" : "守备力"}${stat.value}${
      stat.op === "lte" ? "以下" : stat.op === "gte" ? "以上" : ""
    }`;
  }

  function parseSmallNumber(value) {
    if (/^\d+$/.test(value)) return Number(value);
    const digits = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    if (value === "十") return 10;
    if (value.includes("十")) {
      const [tens, ones] = value.split("十");
      return (tens ? digits[tens] || 0 : 1) * 10 + (ones ? digits[ones] || 0 : 0);
    }
    return digits[value] || 0;
  }

  function genericRecordMatches(record, target) {
    if (record.kinds.length && !record.kinds.includes(target.kind)) return false;
    if (record.attributes.length && !record.attributes.includes(target.attr)) return false;
    if (record.races.length && !record.races.includes(target.race)) return false;
    if (record.levels.length) {
      if (!target.lvl) return false;
      const levelOk = record.levels.some((level) => {
        if (level.op === "lte") return target.lvl <= level.value;
        if (level.op === "gte") return target.lvl >= level.value;
        return target.lvl === level.value;
      });
      if (!levelOk) return false;
    }
    for (const stat of record.stats || []) {
      const value = target[stat.key];
      if (value == null) return false;
      if (stat.op === "lte" && value > stat.value) return false;
      if (stat.op === "gte" && value < stat.value) return false;
      if (stat.op === "eq" && value !== stat.value) return false;
    }
    const targetTags = new Set(target.tags || []);
    if (record.tuner === true && !targetTags.has("调整")) return false;
    if (record.tuner === false && targetTags.has("调整")) return false;
    for (const tag of record.tags) {
      if (!targetTags.has(tag)) return false;
    }
    for (const tag of record.excludedTags || []) {
      if (targetTags.has(tag)) return false;
    }

    const targetNames = [...supportNames(target)];
    if (record.fields.length) {
      const fieldOk = record.fields.some((field) => {
        if (!targetNames.some((name) => name.includes(field.value))) return false;
        if (field.kind && field.kind !== target.kind) return false;
        if (field.tag && !targetTags.has(field.tag)) return false;
        return true;
      });
      if (!fieldOk) return false;
    }
    if (record.mentioned.length) {
      const targetText = loose(`${target.desc || ""} ${target.pend || ""}`);
      if (!record.mentioned.some((field) => targetText.includes(field.value))) return false;
    }
    if (record.exclusions.length && targetNames.some((name) => record.exclusions.some((value) => name.includes(value)))) {
      return false;
    }
    return true;
  }

  function getSupportAnalysis(target) {
    if (state.supportCache.has(target.id)) return state.supportCache.get(target.id);
    const names = supportNames(target);
    const candidateIds = new Set();
    for (const name of names) {
      for (const candidate of referenceIndex.get(name) || []) {
        if (candidate.id !== target.id) candidateIds.add(candidate.id);
      }
    }

    const allowSummon = target.kind === "monster";
    const categoryMaps = {
      hand: new Map(),
      summon: new Map(),
      place: new Map(),
      set: new Map(),
      grave: new Map(),
    };
    const cardsById = new Map();
    const addEntry = (method, card, excerpt, labels = [], named = false) => {
      const map = categoryMaps[method];
      if (!map) return;
      let entry = map.get(card.id);
      if (!entry) {
        entry = { card, excerpt, named, matchLabels: new Set() };
        map.set(card.id, entry);
      }
      if (named) entry.named = true;
      if (excerpt && !entry.excerpt) entry.excerpt = excerpt;
      for (const label of labels) {
        if (label) entry.matchLabels.add(label);
      }
      cardsById.set(card.id, card);
    };

    for (const id of candidateIds) {
      const candidate = state.cardById.get(id);
      if (!candidate) continue;
      const classification = classifySupportCard(candidate, names, allowSummon);
      if (!classification.methods.length) continue;
      for (const method of classification.methods) {
        addEntry(method, candidate, classification.excerpts[method], [], true);
      }
    }

    const isExtra = isExtraDeckCard(target);
    if (!isExtra) {
      for (const record of ensureGenericAccessIndex()) {
        if (record.card.id === target.id) continue;
        if (record.method === "summon" && target.kind !== "monster") continue;
        if (!genericRecordMatches(record, target)) continue;
        addEntry(record.method, record.card, record.excerpt, [record.label]);
      }
    }

    const collator = new Intl.Collator("zh-Hans-CN", { sensitivity: "base" });
    const categories = {};
    for (const [method, map] of Object.entries(categoryMaps)) {
      categories[method] = [...map.values()]
        .map((entry) => ({ ...entry, matchLabels: [...entry.matchLabels] }))
        .sort((a, b) => {
          if (a.named !== b.named) return a.named ? -1 : 1;
          const aField = a.matchLabels.some((label) => label.includes("「"));
          const bField = b.matchLabels.some((label) => label.includes("「"));
          if (aField !== bField) return aField ? -1 : 1;
          return collator.compare(a.card.name, b.card.name) || a.card.id - b.card.id;
        });
    }

    const allCards = [...cardsById.values()].sort(
      (a, b) => collator.compare(a.name, b.name) || a.id - b.id
    );
    const extra = isExtraDeckCard(target) ? extraSummonInfo(target) : null;
    const analysis = {
      target,
      names,
      isExtra: Boolean(extra),
      categories,
      allCards,
      methods: extra?.methods || [],
      materials: extra?.materials || "",
      condition: extra?.condition || "",
      supportEntries: categories.summon,
      totalUnique: allCards.length,
    };
    state.supportCache.set(target.id, analysis);
    return analysis;
  }

  function targetQuoteInLine(line, names) {
    for (const match of line.matchAll(/「([^」\n]{1,80})」/g)) {
      if (names.has(loose(match[1]))) {
        return {
          start: match.index,
          end: match.index + match[0].length,
          text: match[0],
        };
      }
    }
    return null;
  }

  function supportUnits(text) {
    const units = [];
    for (const rawLine of String(text || "").split(/\n+/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split("。");
      parts.forEach((part, index) => {
        const unit = `${part}${index < parts.length - 1 ? "。" : ""}`.trim();
        if (unit) units.push(unit);
      });
    }
    return units;
  }

  function quotesInUnit(unit) {
    const quotes = [];
    for (const match of unit.matchAll(/「([^」\n]{1,80})」/g)) {
      quotes.push({
        start: match.index,
        end: match.index + match[0].length,
        value: loose(match[1]),
      });
    }
    return quotes;
  }

  function nearestQuoteBefore(quotes, position) {
    let result = null;
    for (const quote of quotes) {
      if (quote.end <= position && (!result || quote.end > result.end)) result = quote;
    }
    return result;
  }

  function nearestQuoteAfter(quotes, position) {
    let result = null;
    for (const quote of quotes) {
      if (quote.start >= position && (!result || quote.start < result.start)) result = quote;
    }
    return result;
  }

  function classifySupportCard(card, names, allowSummon) {
    const excerpts = {};
    for (const text of [card.desc, card.pend]) {
      if (!text) continue;
      for (const unit of supportUnits(text)) {
        if (!targetQuoteInLine(unit, names)) continue;
        if (!excerpts.hand && hasHandAccess(unit, names)) excerpts.hand = supportExcerpt(unit);
        if (allowSummon && !excerpts.summon && hasSummonAccess(unit, names)) {
          excerpts.summon = supportExcerpt(unit);
        }
        if (!excerpts.place && hasPlaceAccess(unit, names)) excerpts.place = supportExcerpt(unit);
        if (!excerpts.set && hasSetAccess(unit, names)) excerpts.set = supportExcerpt(unit);
        if (!excerpts.grave && hasGraveAccess(unit, names)) excerpts.grave = supportExcerpt(unit);
      }
    }
    return { methods: Object.keys(excerpts), excerpts };
  }

  function hasHandAccess(unit, names) {
    const quotes = quotesInUnit(unit);
    for (const match of unit.matchAll(/加入手[卡牌]|加入.{0,8}手[卡牌]/g)) {
      const before = nearestQuoteBefore(quotes, match.index);
      if (!before || !names.has(before.value)) continue;
      const gap = unit.slice(before.end, match.index);
      if (gap.length > 60) continue;
      if (
        /的卡名|卡名记述/.test(gap.slice(0, 14)) &&
        !/^(或者|或|以及|及|和)/.test(gap)
      ) {
        continue;
      }
      if (/(不能|不可)/.test(gap)) continue;
      if (gap.length <= 12 || /或/.test(gap)) return true;
    }
    return false;
  }

  function hasSummonAccess(unit, names) {
    const quotes = quotesInUnit(unit);
    const badGap = /(不能|不可|素材|祭品|给对方观看|给对方确认|给对方展示|送去墓地|丢弃|解放|除外|场合|成功|为对象)/;
    const targetRefs = quotes.filter((quote) => names.has(quote.value));

    for (const ref of targetRefs) {
      const rest = unit.slice(ref.end);
      const summonIndex = rest.indexOf("特殊召唤");
      if (summonIndex === -1) continue;
      const gap = rest.slice(0, summonIndex);
      const after = rest.slice(summonIndex + 4, summonIndex + 20);
      if (gap.length > 60 || badGap.test(gap) || /^(的场合|场合|时|成功)/.test(after)) continue;
      if (!gap.includes("「") || /或/.test(gap)) return true;
    }

    for (const match of unit.matchAll(/特殊召唤/g)) {
      const afterQuote = nearestQuoteAfter(quotes, match.index + 4);
      if (!afterQuote || !names.has(afterQuote.value)) continue;
      const gap = unit.slice(match.index + 4, afterQuote.start);
      if (gap.length <= 12 && !/(以|为对象|场合|成功|的)/.test(gap)) return true;
    }
    return false;
  }

  function hasPlaceAccess(unit, names) {
    if (!/(放置|放到场上)/.test(unit)) return false;
    if (/(盖放|覆盖|里侧表示)/.test(unit)) return false;
    if (/(计数器|指示物)/.test(unit)) return false;
    if (!/(场上|怪兽区域|魔法.{0,5}陷阱.{0,5}区域|灵摆区域|连接区域)/.test(unit)) return false;
    const quotes = quotesInUnit(unit);
    for (const match of unit.matchAll(/放置|放到场上/g)) {
      const after = unit.slice(match.index + match[0].length, match.index + match[0].length + 12);
      if (/^(的|成功|时|场合)/.test(after)) continue;
      const before = nearestQuoteBefore(quotes, match.index);
      if (before && names.has(before.value)) {
        const gap = unit.slice(before.end, match.index);
        if (gap.length <= 35 && !/(不能|不可|的卡名|卡名记述|除外)/.test(gap)) return true;
      }
      const afterQuote = nearestQuoteAfter(quotes, match.index + match[0].length);
      if (afterQuote && names.has(afterQuote.value)) {
        const gap = unit.slice(match.index + match[0].length, afterQuote.start);
        if (gap.length <= 12 && !/(不能|不可|墓地|除外)/.test(gap)) return true;
      }
    }
    return false;
  }

  function hasSetAccess(unit, names) {
    const setPattern = /盖放|覆盖|里侧.{0,4}(?:放置|盖放)/g;
    if (!/盖放|覆盖|里侧.{0,4}(?:放置|盖放)/.test(unit)) return false;
    const quotes = quotesInUnit(unit);
    for (const match of unit.matchAll(setPattern)) {
      const after = unit.slice(match.index + match[0].length, match.index + match[0].length + 12);
      if (/^(的|成功|时|场合)/.test(after)) continue;
      const before = nearestQuoteBefore(quotes, match.index);
      if (before && names.has(before.value)) {
        const gap = unit.slice(before.end, match.index);
        if (gap.length <= 45 && !/(不能|不可|的卡名|卡名记述|除外)/.test(gap)) return true;
      }
      const afterQuote = nearestQuoteAfter(quotes, match.index + match[0].length);
      if (afterQuote && names.has(afterQuote.value)) {
        const gap = unit.slice(match.index + match[0].length, afterQuote.start);
        if (gap.length <= 12 && !/(不能|不可|墓地|除外)/.test(gap)) return true;
      }
    }
    return false;
  }

  function hasGraveAccess(unit, names) {
    const quotes = quotesInUnit(unit);
    for (const match of unit.matchAll(/送去墓地|送入墓地|送墓/g)) {
      const afterVerb = unit.slice(match.index + match[0].length, match.index + match[0].length + 14);
      if (/^(的|成功|时|场合)/.test(afterVerb)) continue;
      const before = nearestQuoteBefore(quotes, match.index);
      if (before && names.has(before.value)) {
        const gap = unit.slice(before.end, match.index);
        if (gap.length <= 45 && !/(不能|不可|被)/.test(gap)) return true;
      }
      const afterQuote = nearestQuoteAfter(quotes, match.index + match[0].length);
      if (afterQuote && names.has(afterQuote.value)) {
        const gap = unit.slice(match.index + match[0].length, afterQuote.start);
        if (gap.length <= 12 && !/(不能|不可|被)/.test(gap)) return true;
      }
    }
    return false;
  }

  function supportExcerpt(line) {
    const text = line.replace(/^[①②③④⑤⑥⑦⑧⑨⑩]\s*/, "").trim();
    return text.length > 200 ? `${text.slice(0, 200)}…` : text;
  }

  function extractExtraSummonText(card) {
    const lines = String(card.desc || "")
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const materials = [];
    const materialSignal = /(＋|\+|×|调整|星怪兽|怪兽.{0,4}只|效果怪兽|通常怪兽|连接怪兽|融合怪兽|同调怪兽|超量怪兽)/;
    let condition = "";

    for (const line of lines) {
      if (/^[①②③④⑤⑥⑦⑧⑨⑩]/.test(line) || /^【/.test(line)) break;
      if (/^(这张卡|这个卡名|此卡)/.test(line)) {
        if (/(特殊召唤|通常召唤|才能)/.test(line)) condition = line;
        break;
      }
      if (!materialSignal.test(line)) break;
      materials.push(line);
      if (materials.length >= 2) break;
    }
    if (!condition) {
      condition = lines.find((line) => /不能通常召唤|才能特殊召唤|才能把这张卡特殊召唤/.test(line)) || "";
    }
    return {
      materials: materials.join(" "),
      condition,
    };
  }

  function extraSummonInfo(card) {
    const tags = new Set(card.tags || []);
    if (EXTRA_DECK_OVERRIDES.has(card.id)) tags.add("融合");
    const methods = EXTRA_SUMMON_METHODS.filter((method) => tags.has(method.tag));
    return {
      methods,
      ...extractExtraSummonText(card),
    };
  }

  function renderSupportSection(card) {
    const analysis = getSupportAnalysis(card);
    state.supportAnalysis = analysis;
    el.detailSupportTitle.textContent = analysis.isExtra ? "特殊召唤方式" : "如何调度这张卡";

    if (analysis.isExtra) {
      const supportCount = analysis.supportEntries.length;
      el.detailSupportTotal.textContent = `${analysis.methods.length} 种方式${supportCount ? ` · ${supportCount} 张效果卡` : ""}`;
      renderExtraSupportBody(analysis);
      return;
    }

    el.detailSupportTotal.textContent = analysis.totalUnique
      ? `${analysis.totalUnique} 张相关卡`
      : "暂无匹配";
    if (!analysis.totalUnique) {
      el.detailSupportBody.innerHTML = `<div class="support-empty">
        <strong>暂未找到调度卡</strong>
        没有发现效果文本写出这张卡名，或按种族 / 属性 / 星级 / 怪兽类型 / 字段匹配到加入手牌、特殊召唤、放置、盖放、送去墓地的卡片。
      </div>`;
      return;
    }

    const tabs = supportTabsFor(analysis);
    if (!tabs.some((tab) => tab.key === state.supportTab && tab.count > 0)) {
      state.supportTab = (tabs.find((tab) => tab.count > 0) || tabs[0]).key;
    }
    renderStandardSupportBody(analysis);
  }

  function supportTabsFor(analysis) {
    const tabs = [
      { key: "hand", label: SUPPORT_CATEGORY_LABELS.hand, count: analysis.categories.hand.length },
      {
        key: "summon",
        label: SUPPORT_CATEGORY_LABELS.summon,
        count: analysis.categories.summon.length,
      },
      { key: "place", label: SUPPORT_CATEGORY_LABELS.place, count: analysis.categories.place.length },
      { key: "set", label: SUPPORT_CATEGORY_LABELS.set, count: analysis.categories.set.length },
      { key: "grave", label: SUPPORT_CATEGORY_LABELS.grave, count: analysis.categories.grave.length },
    ];
    return tabs.filter((tab) => tab.key !== "summon" || analysis.target.kind === "monster");
  }

  function renderStandardSupportBody(analysis) {
    const tabs = supportTabsFor(analysis);
    const active = tabs.find((tab) => tab.key === state.supportTab) || tabs[0];
    state.supportTab = active.key;
    const entries = analysis.categories[active.key] || [];
    const rows = entries.length
      ? renderSupportRows(entries, SUPPORT_CATEGORY_LABELS[active.key])
      : `<div class="support-empty"><strong>暂无「${SUPPORT_CATEGORY_LABELS[active.key]}」分类的卡片</strong>没有匹配到带有该步骤的直接写名卡或符合条件的泛用卡。</div>`;

    el.detailSupportBody.innerHTML = `
      <div class="support-tabs" role="tablist" aria-label="调度方式">
        ${tabs
          .map(
            (tab) => `<button type="button" role="tab" class="support-tab${tab.key === active.key ? " is-active" : ""}" data-support-tab="${tab.key}" aria-selected="${tab.key === active.key}">
              ${tab.label}<b>${tab.count}</b>
            </button>`
          )
          .join("")}
      </div>
      <div class="support-list-wrap">${rows}</div>`;
    attachSupportImageFallbacks();
  }

  function renderExtraSupportBody(analysis) {
    const methodHtml = analysis.methods.length
      ? `<div class="summon-methods">${analysis.methods
          .map(
            (method) => `<div class="summon-method">
              <span class="summon-method-key">${method.icon}</span>
              <div class="summon-method-copy"><strong>${method.label}</strong></div>
            </div>`
          )
          .join("")}</div>`
      : `<div class="support-empty"><strong>未识别到标准召唤方式</strong>请以卡片文本和官方裁定为准。</div>`;

    const materialsHtml = analysis.materials
      ? `<div class="summon-condition"><strong>召唤素材</strong><br>${escapeHtml(analysis.materials)}</div>`
      : "";
    const conditionHtml = analysis.condition
      ? `<div class="summon-condition"><strong>特殊召唤条件</strong><br>${escapeHtml(analysis.condition)}</div>`
      : !analysis.materials
        ? `<div class="summon-condition"><strong>召唤条件</strong><br>卡片文本没有列出明确的召唤素材，请以卡片规则与官方裁定为准。</div>`
        : "";
    const supportHtml = analysis.supportEntries.length
      ? `<div class="support-subhead"><span>卡片效果特殊召唤</span><b>${analysis.supportEntries.length}</b></div>${renderSupportRows(analysis.supportEntries, "效果特殊召唤")}`
      : `<div class="support-empty"><strong>暂无写名的效果召唤卡</strong>没有发现效果文本中明确写有这张卡名并特殊召唤它的卡片。</div>`;

    el.detailSupportBody.innerHTML = methodHtml + materialsHtml + conditionHtml + supportHtml;
    attachSupportImageFallbacks();
  }

  function renderSupportRows(entries, label) {
    const shown = entries.slice(0, SUPPORT_RESULT_LIMIT);
    const more =
      entries.length > SUPPORT_RESULT_LIMIT
        ? `<p class="support-more">共 ${entries.length} 张，仅显示前 ${SUPPORT_RESULT_LIMIT} 张</p>`
        : "";
    return `<div class="support-list">${shown
      .map((entry) => supportRowMarkup(entry, label))
      .join("")}</div>${more}`;
  }

  function supportRowMarkup(entry, label) {
    const card = entry.card;
    const meta = [KIND_LABELS[card.kind], ...(card.tags || []).slice(0, 2)]
      .filter(Boolean)
      .join(" · ");
    return `<button type="button" class="support-row" data-support-id="${card.id}" aria-label="查看 ${escapeHtml(card.name)} 的卡片详情">
      <img src="${imageUrl(card, "thumb").replace("/fw/300/quality/82", "/fw/150/quality/70")}" alt="" loading="lazy" referrerpolicy="no-referrer">
      <span class="support-copy">
        <strong>${escapeHtml(card.name)}</strong>
        <small>${escapeHtml(meta)}</small>
        ${(entry.matchLabels || []).length ? `<span class="support-match">匹配条件：${escapeHtml(entry.matchLabels.join(" / "))}</span>` : ""}
        <span class="support-excerpt">${escapeHtml(entry.excerpt)}</span>
      </span>
      <span class="support-row-tag">${escapeHtml(label)}</span>
    </button>`;
  }

  function attachSupportImageFallbacks() {
    $$(".support-row img", el.detailSupportBody).forEach((img) => {
      img.addEventListener(
        "error",
        () => {
          img.src = "assets/card-back.svg";
        },
        { once: true }
      );
    });
  }

  function handleSupportClick(event) {
    const tab = event.target.closest("[data-support-tab]");
    if (tab && state.supportAnalysis) {
      state.supportTab = tab.dataset.supportTab;
      renderStandardSupportBody(state.supportAnalysis);
      return;
    }
    const row = event.target.closest("[data-support-id]");
    if (row && state.supportAnalysis) {
      const id = Number(row.dataset.supportId);
      const context = [state.supportAnalysis.target, ...state.supportAnalysis.allCards];
      openDetail(id, context);
      requestAnimationFrame(() => el.detailClose.focus({ preventScroll: true }));
    }
  }

  /* ========================================================================
     Favorites
     ======================================================================== */

  function loadFavorites() {
    try {
      const parsed = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.map(Number).filter((id) => Number.isFinite(id) && id > 0));
    } catch {
      return new Set();
    }
  }

  function persistFavorites() {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
    } catch {
      // Private browsing or a full storage quota should not break the archive.
    }
  }

  function toggleFavorite(id) {
    if (!state.cardById.has(id)) return;
    const adding = !state.favorites.has(id);
    if (adding) state.favorites.add(id);
    else state.favorites.delete(id);
    persistFavorites();
    updateFavoriteChrome();
    updateFavoriteButtons(id);
    if (state.currentDetail?.id === id && state.detailOpen) {
      const active = state.favorites.has(id);
      el.detailFavorite.classList.toggle("is-favorite", active);
      el.detailFavorite.setAttribute("aria-pressed", String(active));
      $("span", el.detailFavorite).textContent = active ? "已收藏" : "收藏";
    }
    if (state.view === "favorites") {
      renderFavorites();
    }
    showToast(adding ? `已收藏「${state.cardById.get(id).name}」` : "已从收藏中移除");
  }

  function updateFavoriteButtons(id) {
    const active = state.favorites.has(id);
    $$(`[data-fav-id="${id}"]`).forEach((button) => {
      button.classList.toggle("is-favorite", active);
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute(
        "aria-label",
        `${active ? "取消收藏" : "收藏"} ${state.cardById.get(id)?.name || ""}`
      );
    });
  }

  function updateFavoriteChrome() {
    const count = state.favorites.size;
    el.navFavCount.hidden = count === 0;
    el.navFavCount.textContent = count > 99 ? "99+" : String(count);
    el.favoritesCount.textContent = `${formatNumber(count)} 张卡片`;
    el.clearFavorites.hidden = count === 0;
    if (count === 0) {
      restoreClearFavoritesLabel();
    }
  }

  function renderFavorites() {
    if (!state.ready) return;
    const cards = [...state.favorites]
      .reverse()
      .map((id) => state.cardById.get(id))
      .filter(Boolean);
    el.favoritesGrid.innerHTML = "";
    el.favoritesEmpty.hidden = cards.length > 0;
    el.favoritesGrid.hidden = cards.length === 0;
    if (!cards.length) return;
    const fragment = document.createDocumentFragment();
    cards.forEach((card, index) => fragment.appendChild(createCardTile(card, index)));
    el.favoritesGrid.appendChild(fragment);
  }

  function bindFavoriteEvents() {
    el.clearFavorites.addEventListener("click", () => {
      if (!state.favorites.size) return;
      if (!clearFavoritesArmed) {
        clearFavoritesArmed = true;
        el.clearFavorites.textContent = "再次点击确认清空";
        window.clearTimeout(clearFavoritesTimer);
        clearFavoritesTimer = window.setTimeout(restoreClearFavoritesLabel, 3200);
        return;
      }
      state.favorites.clear();
      persistFavorites();
      updateFavoriteChrome();
      renderFavorites();
      showToast("收藏已清空");
      restoreClearFavoritesLabel();
    });
  }

  function restoreClearFavoritesLabel() {
    clearFavoritesArmed = false;
    el.clearFavorites.textContent = "清空收藏";
    window.clearTimeout(clearFavoritesTimer);
  }

  /* ========================================================================
     Deck builder
     ======================================================================== */

  function emptyDeckObject() {
    return {
      name: "我的卡组",
      main: {},
      extra: {},
      side: {},
      enforceBanlist: true,
    };
  }

  function sanitizeCountsMap(source) {
    const result = {};
    if (!source || typeof source !== "object") return result;
    for (const [key, raw] of Object.entries(source)) {
      const id = Number(key);
      const count = Math.floor(Number(raw));
      if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(count) || count <= 0) continue;
      result[id] = Math.min(MAX_COPIES, count);
    }
    return result;
  }

  function loadDeck() {
    const fallback = emptyDeckObject();
    try {
      const parsed = JSON.parse(localStorage.getItem(DECK_KEY) || "null");
      if (!parsed || typeof parsed !== "object") return fallback;
      const name = typeof parsed.name === "string" && parsed.name.trim()
        ? parsed.name.trim().slice(0, 40)
        : fallback.name;
      return {
        name,
        main: sanitizeCountsMap(parsed.main),
        extra: sanitizeCountsMap(parsed.extra),
        side: sanitizeCountsMap(parsed.side),
        enforceBanlist: parsed.enforceBanlist !== false,
      };
    } catch {
      return fallback;
    }
  }

  function sanitizeDeck(validIds) {
    let changed = false;
    for (const zone of DECK_ZONES) {
      const source = state.deck[zone] && typeof state.deck[zone] === "object" ? state.deck[zone] : {};
      const next = {};
      for (const [key, raw] of Object.entries(source)) {
        const id = Number(key);
        const count = Math.floor(Number(raw));
        if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(count) || count <= 0 || !validIds.has(id)) {
          changed = true;
          continue;
        }
        const clamped = Math.min(MAX_COPIES, count);
        if (clamped !== count) changed = true;
        next[id] = clamped;
      }
      state.deck[zone] = next;
    }
    if (!String(state.deck.name || "").trim()) {
      state.deck.name = "我的卡组";
      changed = true;
    }
    return changed;
  }

  function persistDeck() {
    try {
      localStorage.setItem(
        DECK_KEY,
        JSON.stringify({
          name: state.deck.name,
          main: state.deck.main,
          extra: state.deck.extra,
          side: state.deck.side,
          enforceBanlist: Boolean(state.deck.enforceBanlist),
        })
      );
    } catch {
      // A full storage quota should never break deck construction.
    }
  }

  function isExtraDeckCard(card) {
    return Boolean(
      card &&
      card.kind === "monster" &&
      (EXTRA_DECK_OVERRIDES.has(card.id) ||
        (card.tags || []).some((tag) => EXTRA_DECK_TAGS.has(tag)))
    );
  }

  function autoDeckZone(card) {
    return isExtraDeckCard(card) ? "extra" : "main";
  }

  function allowedDeckZones(card) {
    return isExtraDeckCard(card) ? ["extra", "side"] : ["main", "side"];
  }

  function deckZoneCount(zone) {
    return Object.values(state.deck[zone] || {}).reduce((sum, count) => sum + (Number(count) || 0), 0);
  }

  function deckTotalCount() {
    return DECK_ZONES.reduce((sum, zone) => sum + deckZoneCount(zone), 0);
  }

  function deckCardTotal(id) {
    return DECK_ZONES.reduce((sum, zone) => sum + (Number(state.deck[zone]?.[id]) || 0), 0);
  }

  function deckCopyLimit(card) {
    if (!card) return 0;
    if (!state.deck.enforceBanlist) return MAX_COPIES;
    if (card.ban === "forbidden") return 0;
    if (card.ban === "limited") return 1;
    if (card.ban === "semi") return 2;
    return MAX_COPIES;
  }

  function deckZoneEntries(zone) {
    const collator = new Intl.Collator("zh-Hans-CN", { sensitivity: "base" });
    return Object.entries(state.deck[zone] || {})
      .map(([id, count]) => ({ card: state.cardById.get(Number(id)), count: Number(count) }))
      .filter((entry) => entry.card && entry.count > 0)
      .sort((a, b) => collator.compare(a.card.name, b.card.name) || a.card.id - b.card.id);
  }

  function deckAllCards() {
    const seen = new Set();
    const cards = [];
    for (const zone of DECK_ZONES) {
      for (const entry of deckZoneEntries(zone)) {
        if (seen.has(entry.card.id)) continue;
        seen.add(entry.card.id);
        cards.push(entry.card);
      }
    }
    return cards;
  }

  function deckAddButtonText(card) {
    const total = deckCardTotal(card.id);
    const limit = deckCopyLimit(card);
    if (limit === 0) return `「${card.name}」在当前简中 OCG 卡表中为禁止卡`;
    const zoneLabel = DECK_ZONE_INFO[autoDeckZone(card)].label;
    return `加入${zoneLabel}「${card.name}」，当前 ${total}/${limit} 张`;
  }

  function addCardToDeck(id, requestedZone = null, { silent = false, focus = null } = {}) {
    if (!state.ready) return false;
    const card = state.cardById.get(Number(id));
    if (!card) {
      showToast("没有找到这张卡片", "error");
      return false;
    }

    let zone = DECK_ZONE_INFO[requestedZone] ? requestedZone : autoDeckZone(card);
    if (zone === "main" && isExtraDeckCard(card)) zone = "extra";
    if (zone === "extra" && !isExtraDeckCard(card)) {
      showToast("这张卡不能放入额外卡组", "error");
      return false;
    }

    const limit = deckCopyLimit(card);
    if (limit <= 0) {
      showToast(`「${card.name}」在当前简中 OCG 卡表中为禁止卡，不能加入卡组`, "error");
      return false;
    }
    const total = deckCardTotal(card.id);
    if (total >= limit) {
      showToast(`「${card.name}」最多只能放入 ${limit} 张`, "error");
      return false;
    }

    const zoneInfo = DECK_ZONE_INFO[zone];
    if (deckZoneCount(zone) >= zoneInfo.limit) {
      showToast(`${zoneInfo.label}已满 ${zoneInfo.limit} 张`, "error");
      return false;
    }

    state.deck[zone][card.id] = (Number(state.deck[zone][card.id]) || 0) + 1;
    afterDeckChange(card.id, focus);
    if (!silent) {
      showToast(`已加入${zoneInfo.label}「${card.name}」 · 合计 ${deckCardTotal(card.id)}/${limit} 张`);
    }
    return true;
  }

  function changeDeckCount(id, zone, delta) {
    const card = state.cardById.get(Number(id));
    if (!card) return;
    if (delta > 0) {
      addCardToDeck(card.id, zone, { focus: { id: card.id, zone, control: "inc" } });
      return;
    }
    const count = Number(state.deck[zone]?.[card.id] || 0);
    if (count <= 0) return;
    if (count === 1) delete state.deck[zone][card.id];
    else state.deck[zone][card.id] = count - 1;
    afterDeckChange(card.id, { id: card.id, zone, control: "dec" });
  }

  function moveDeckStack(id, from, to) {
    const card = state.cardById.get(Number(id));
    if (!card || !DECK_ZONE_INFO[to] || from === to) return;
    const count = Number(state.deck[from]?.[card.id] || 0);
    if (!count) return;

    if (to === "main" && isExtraDeckCard(card)) {
      showToast("额外卡组的卡片不能移入主卡组", "error");
      renderDeck();
      return;
    }
    if (to === "extra" && !isExtraDeckCard(card)) {
      showToast("只有融合、同调、超量、连接怪兽可以放入额外卡组", "error");
      renderDeck();
      return;
    }
    const targetInfo = DECK_ZONE_INFO[to];
    if (deckZoneCount(to) + count > targetInfo.limit) {
      showToast(`${targetInfo.label}最多只能放入 ${targetInfo.limit} 张`, "error");
      renderDeck();
      return;
    }

    delete state.deck[from][card.id];
    state.deck[to][card.id] = (Number(state.deck[to][card.id]) || 0) + count;
    afterDeckChange(card.id, { id: card.id, zone: to, control: "select" });
    showToast(`已将「${card.name}」×${count} 移至${targetInfo.label}`);
  }

  function afterDeckChange(cardId = null, focus = null) {
    if (clearDeckArmed) restoreClearDeckLabel();
    persistDeck();
    updateDeckChrome();
    if (cardId != null) updateDeckButtons(cardId);
    else refreshDeckButtons();
    if (state.currentDetail) updateDetailDeckStrip();
    if (state.view === "deck") renderDeck({ focus });
  }

  function updateDeckChrome() {
    const total = deckTotalCount();
    el.navDeckCount.hidden = total === 0;
    el.navDeckCount.textContent = total > 99 ? "99+" : String(total);
    el.deckTotal.textContent = `共 ${formatNumber(total)} 张`;
  }

  function updateDeckButtons(id) {
    if (!state.ready) return;
    const card = state.cardById.get(Number(id));
    if (!card) return;
    const total = deckCardTotal(card.id);
    const limit = deckCopyLimit(card);
    const label = deckAddButtonText(card);
    $$(`[data-deck-add="${card.id}"]`).forEach((button) => {
      button.classList.toggle("has-cards", total > 0);
      button.classList.toggle("is-banned", limit === 0);
      button.setAttribute("aria-label", label);
      button.title = label;
    });
  }

  function refreshDeckButtons() {
    if (!state.ready) return;
    const ids = new Set($$("[data-deck-add]").map((button) => Number(button.dataset.deckAdd)));
    ids.forEach((id) => updateDeckButtons(id));
  }

  function updateDetailDeckStrip() {
    const card = state.currentDetail;
    if (!card || !el.detailDeckStrip) return;
    const total = deckCardTotal(card.id);
    const limit = deckCopyLimit(card);
    const zone = autoDeckZone(card);
    const zoneInfo = DECK_ZONE_INFO[zone];
    const zoneFull = deckZoneCount(zone) >= zoneInfo.limit;
    const sideFull = deckZoneCount("side") >= DECK_ZONE_INFO.side.limit;
    const atLimit = limit > 0 && total >= limit;

    if (limit === 0) {
      el.detailDeckAddLabel.textContent = "禁止卡";
      el.detailDeckCount.textContent = "当前简中 OCG 卡表禁止加入";
    } else if (atLimit) {
      el.detailDeckAddLabel.textContent = "已达上限";
      el.detailDeckCount.textContent = `卡组中 ${total} 张 · 上限 ${limit} 张`;
    } else if (zoneFull) {
      el.detailDeckAddLabel.textContent = `${zoneInfo.label}已满`;
      el.detailDeckCount.textContent = total
        ? `卡组中 ${total} 张 · 上限 ${limit} 张`
        : `尚未加入 · 上限 ${limit} 张`;
    } else {
      el.detailDeckAddLabel.textContent = `加入${zoneInfo.label}`;
      el.detailDeckCount.textContent = total
        ? `卡组中 ${total} 张 · 上限 ${limit} 张`
        : `尚未加入 · 上限 ${limit} 张`;
    }

    let addReason = `加入${zoneInfo.label}`;
    if (limit === 0) addReason = "当前简中 OCG 卡表禁止此卡";
    else if (atLimit) addReason = `已达到同名卡上限 ${limit} 张`;
    else if (zoneFull) addReason = `${zoneInfo.label}已满 ${zoneInfo.limit} 张`;
    el.detailDeckAdd.disabled = limit === 0 || atLimit || zoneFull;
    el.detailDeckAdd.title = el.detailDeckAdd.disabled ? addReason : `加入${zoneInfo.label}`;

    let sideReason = "加入副卡组";
    if (limit === 0) sideReason = "当前简中 OCG 卡表禁止此卡";
    else if (atLimit) sideReason = `已达到同名卡上限 ${limit} 张`;
    else if (sideFull) sideReason = "副卡组已满 15 张";
    el.detailDeckSide.disabled = limit === 0 || atLimit || sideFull;
    el.detailDeckSide.title = el.detailDeckSide.disabled ? sideReason : "加入副卡组";
  }

  function deckValidation() {
    const counts = {
      main: deckZoneCount("main"),
      extra: deckZoneCount("extra"),
      side: deckZoneCount("side"),
    };
    const total = deckTotalCount();
    if (total === 0) {
      return { empty: true, legal: false, counts, total, pending: [], hard: [] };
    }

    const pending = [];
    const hard = [];
    if (counts.main < DECK_ZONE_INFO.main.targetMin) {
      pending.push(`主卡组还差 ${DECK_ZONE_INFO.main.targetMin - counts.main} 张`);
    }
    if (counts.main > DECK_ZONE_INFO.main.limit) hard.push("主卡组超过 60 张");
    if (counts.extra > DECK_ZONE_INFO.extra.limit) hard.push("额外卡组超过 15 张");
    if (counts.side > DECK_ZONE_INFO.side.limit) hard.push("副卡组超过 15 张");

    for (const zone of DECK_ZONES) {
      for (const entry of deckZoneEntries(zone)) {
        if (zone === "main" && isExtraDeckCard(entry.card)) {
          hard.push(`「${entry.card.name}」是额外卡组卡片`);
        }
        if (zone === "extra" && !isExtraDeckCard(entry.card)) {
          hard.push(`「${entry.card.name}」不能放入额外卡组`);
        }
      }
    }

    const checked = new Set();
    for (const zone of DECK_ZONES) {
      for (const entry of deckZoneEntries(zone)) {
        if (checked.has(entry.card.id)) continue;
        checked.add(entry.card.id);
        const card = entry.card;
        const cardTotal = deckCardTotal(card.id);
        const limit = deckCopyLimit(card);
        if (state.deck.enforceBanlist && card.ban === "forbidden") {
          hard.push(`「${card.name}」为简中 OCG 禁止卡`);
        } else if (cardTotal > limit) {
          hard.push(`「${card.name}」超出同名卡上限（最多 ${limit} 张）`);
        }
      }
    }

    const uniq = (values) => [...new Set(values)];
    return {
      empty: false,
      legal: pending.length === 0 && hard.length === 0,
      counts,
      total,
      pending: uniq(pending),
      hard: uniq(hard),
    };
  }

  function updateDeckLegality() {
    const validation = deckValidation();
    const label = $("span", el.deckLegality);
    el.deckLegality.className = "deck-legality";
    let tone = "is-empty";
    let message = "空卡组";
    let detail = "从查卡页点击卡片右下角的 + 开始构筑卡组";

    if (!validation.empty && validation.legal) {
      tone = "is-legal";
      message = state.deck.enforceBanlist ? "卡组可出战" : "结构合法";
      detail = state.deck.enforceBanlist
        ? "主卡组、额外卡组、副卡组与简中 OCG 禁限均符合规则"
        : "已关闭简中 OCG 禁限校验；仍会检查卡组数量与同名卡上限";
    } else if (!validation.empty) {
      const hasHard = validation.hard.length > 0;
      tone = hasHard ? "is-invalid" : "is-pending";
      if (hasHard) {
        message = validation.hard.length > 1
          ? `卡组有 ${validation.hard.length} 项规则问题`
          : validation.hard[0];
      } else {
        message = validation.pending[0] || "卡组尚未满足规则";
      }
      detail = [...validation.pending, ...validation.hard].join(" · ");
    }

    el.deckLegality.classList.add(tone);
    label.textContent = message;
    el.deckLegality.title = detail;
  }

  function renderDeck({ focus = null } = {}) {
    if (!state.ready) return;
    if (document.activeElement !== el.deckName) el.deckName.value = state.deck.name;
    el.deckEnforceBan.checked = Boolean(state.deck.enforceBanlist);

    const counts = {
      main: deckZoneCount("main"),
      extra: deckZoneCount("extra"),
      side: deckZoneCount("side"),
    };
    const total = counts.main + counts.extra + counts.side;

    el.deckMainCount.textContent = formatNumber(counts.main);
    el.deckExtraCount.textContent = formatNumber(counts.extra);
    el.deckSideCount.textContent = formatNumber(counts.side);
    el.deckMainProgress.style.width = `${Math.min(100, (counts.main / DECK_ZONE_INFO.main.limit) * 100)}%`;
    el.deckExtraProgress.style.width = `${Math.min(100, (counts.extra / DECK_ZONE_INFO.extra.limit) * 100)}%`;
    el.deckSideProgress.style.width = `${Math.min(100, (counts.side / DECK_ZONE_INFO.side.limit) * 100)}%`;
    el.deckTotal.textContent = `共 ${formatNumber(total)} 张`;

    const mainCard = el.deckMainCount.closest("[data-zone-summary]");
    if (mainCard) {
      mainCard.classList.toggle("is-valid", counts.main >= 40 && counts.main <= 60);
      mainCard.classList.toggle("is-over", counts.main > 60);
    }

    $$("[data-zone-count]", el.deckBoard).forEach((node) => {
      node.textContent = formatNumber(counts[node.dataset.zoneCount] || 0);
    });

    let monsters = 0;
    let spells = 0;
    let traps = 0;
    for (const entry of deckZoneEntries("main")) {
      if (entry.card.kind === "monster") monsters += entry.count;
      else if (entry.card.kind === "spell") spells += entry.count;
      else traps += entry.count;
    }
    el.deckBreakdown.textContent = counts.main
      ? `主卡组 · 怪兽 ${monsters} / 魔法 ${spells} / 陷阱 ${traps}`
      : "主卡组 · 暂无卡片";

    for (const zone of DECK_ZONES) renderDeckZone(zone);
    updateDeckLegality();

    el.deckCopy.disabled = total === 0;
    el.deckExport.disabled = total === 0;
    el.deckClear.disabled = total === 0;
    if (total === 0) restoreClearDeckLabel();
    updateDeckChrome();

    if (focus) {
      const row = el.deckBoard.querySelector(
        `.deck-row[data-deck-id="${focus.id}"][data-deck-zone="${focus.zone}"]`
      );
      if (row) {
        let target = null;
        if (focus.control === "select") target = $("[data-deck-move]", row);
        else if (focus.control === "inc") target = $("[data-deck-inc]", row);
        else if (focus.control === "dec") target = $("[data-deck-dec]", row);
        if (!target || target.disabled) target = $("[data-deck-open]", row);
        target?.focus({ preventScroll: true });
      } else {
        el.deckBoard.focus({ preventScroll: true });
      }
    }
  }

  function renderDeckZone(zone) {
    const list = {
      main: el.deckMainList,
      extra: el.deckExtraList,
      side: el.deckSideList,
    }[zone];
    if (!list) return;
    const scrollTop = list.scrollTop;
    const entries = deckZoneEntries(zone);

    if (!entries.length) {
      list.innerHTML = `<div class="deck-zone-empty">
        <strong>${zone === "main" ? "主卡组还是空的" : "尚未加入卡片"}</strong>
        从查卡页点击卡片右下角的 + 快速加入${zone === "main" ? '<br><button type="button" data-go-search>去查卡</button>' : ""}
      </div>`;
    } else {
      list.innerHTML = entries.map((entry) => deckRowMarkup(entry.card, zone, entry.count)).join("");
      $$("img", list).forEach((img) => {
        img.addEventListener("error", () => {
          img.src = "assets/card-back.svg";
        }, { once: true });
      });
    }
    list.scrollTop = scrollTop;
  }

  function deckRowMarkup(card, zone, count) {
    const total = deckCardTotal(card.id);
    const limit = deckCopyLimit(card);
    const zoneInfo = DECK_ZONE_INFO[zone];
    const zoneFull = deckZoneCount(zone) >= zoneInfo.limit;
    const canInc = limit > 0 && total < limit && !zoneFull;
    const illegal =
      (state.deck.enforceBanlist && card.ban === "forbidden") || total > limit;
    const allowedZones = allowedDeckZones(card);
    if (!allowedZones.includes(zone)) allowedZones.unshift(zone);
    const zoneOptions = allowedZones
      .map(
        (key) =>
          `<option value="${key}" ${key === zone ? "selected" : ""}>${DECK_ZONE_INFO[key].short}</option>`
      )
      .join("");
    const meta = [KIND_LABELS[card.kind], card.attr, card.race ? `${card.race}族` : ""]
      .filter(Boolean)
      .map((value) => escapeHtml(value))
      .join(" · ");
    const banBadge = card.ban
      ? `<span class="deck-row-ban ${card.ban}">${BAN_LABELS[card.ban]}</span>`
      : "";

    return `<div class="deck-row${illegal ? " is-illegal" : ""}" data-deck-id="${card.id}" data-deck-zone="${zone}">
      <button type="button" class="deck-row-art" data-deck-open aria-label="查看 ${escapeHtml(card.name)} 的卡片详情">
        <img src="${imageUrl(card, "thumb").replace("/fw/300/quality/82", "/fw/150/quality/70")}" alt="" loading="lazy" referrerpolicy="no-referrer">
      </button>
      <div class="deck-row-body">
        <button type="button" class="deck-row-name" data-deck-open>${escapeHtml(card.name)}</button>
        <div class="deck-row-meta">${banBadge}<span>${meta}</span><span>合计 ${total}/${limit}</span></div>
      </div>
      <div class="deck-qty">
        <button type="button" data-deck-dec aria-label="减少一张 ${escapeHtml(card.name)}">−</button>
        <span>${count}</span>
        <button type="button" data-deck-inc aria-label="增加一张 ${escapeHtml(card.name)}" ${canInc ? "" : "disabled"}>+</button>
      </div>
      <select class="deck-move-select" data-deck-move aria-label="移动 ${escapeHtml(card.name)}">${zoneOptions}</select>
    </div>`;
  }

  function handleDeckBoardClick(event) {
    if (event.target.closest("[data-go-search]")) {
      setView("search", { focusSearch: true });
      return;
    }
    const row = event.target.closest(".deck-row");
    if (!row) return;
    const id = Number(row.dataset.deckId);
    const zone = row.dataset.deckZone;

    if (event.target.closest("[data-deck-open]")) {
      openDetail(id, deckAllCards());
      return;
    }
    if (event.target.closest("[data-deck-inc]")) {
      changeDeckCount(id, zone, 1);
      return;
    }
    if (event.target.closest("[data-deck-dec]")) {
      changeDeckCount(id, zone, -1);
    }
  }

  function bindDeckEvents() {
    el.deckName.addEventListener("input", () => {
      state.deck.name = el.deckName.value.replace(/[\r\n\t]/g, "").slice(0, 40);
      persistDeck();
    });
    el.deckName.addEventListener("blur", () => {
      const name = el.deckName.value.trim() || "我的卡组";
      state.deck.name = name;
      el.deckName.value = name;
      persistDeck();
    });
    el.deckName.addEventListener("keydown", (event) => {
      if (event.key === "Enter") el.deckName.blur();
    });

    el.deckEnforceBan.addEventListener("change", () => {
      state.deck.enforceBanlist = el.deckEnforceBan.checked;
      afterDeckChange(null);
      showToast(
        state.deck.enforceBanlist
          ? "已启用简中 OCG 禁限校验"
          : "已关闭禁限校验，同名卡仍最多 3 张"
      );
    });

    el.deckCopy.addEventListener("click", copyDeckList);
    el.deckExport.addEventListener("click", downloadYdk);
    el.deckClear.addEventListener("click", handleClearDeck);
    el.deckBoard.addEventListener("click", handleDeckBoardClick);
    el.deckBoard.addEventListener("change", (event) => {
      const select = event.target.closest("[data-deck-move]");
      if (!select) return;
      const row = select.closest(".deck-row");
      if (!row) return;
      moveDeckStack(Number(row.dataset.deckId), row.dataset.deckZone, select.value);
    });
  }

  function deckListText() {
    const lines = [`# ${state.deck.name}`, ""];
    for (const zone of DECK_ZONES) {
      const info = DECK_ZONE_INFO[zone];
      const entries = deckZoneEntries(zone);
      lines.push(`## ${info.label} (${deckZoneCount(zone)})`);
      if (!entries.length) lines.push("（空）");
      for (const entry of entries) {
        lines.push(`${entry.count}x ${entry.card.name} #${entry.card.id}`);
      }
      lines.push("");
    }
    return `${lines.join("\n").trim()}\n`;
  }

  async function copyDeckList() {
    if (deckTotalCount() === 0) return;
    const ok = await copyText(deckListText());
    showToast(ok ? "卡组清单已复制" : "复制失败，请稍后再试", ok ? "info" : "error");
  }

  function ydkText() {
    const lines = ["#created by 决斗图鉴 Duel Codex", "#main"];
    for (const zone of DECK_ZONES) {
      if (zone === "extra") lines.push("#extra");
      if (zone === "side") lines.push("!side");
      for (const entry of deckZoneEntries(zone)) {
        for (let index = 0; index < entry.count; index += 1) {
          lines.push(String(entry.card.id));
        }
      }
    }
    return `${lines.join("\n")}\n`;
  }

  function downloadYdk() {
    if (deckTotalCount() === 0) return;
    const blob = new Blob([ydkText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safeName = (state.deck.name || "duel-codex-deck")
      .replace(/[\\/:*?"<>|\s]+/g, "_")
      .slice(0, 60) || "duel-codex-deck";
    anchor.href = url;
    anchor.download = `${safeName}.ydk`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast("YDK 文件已导出");
  }

  function handleClearDeck() {
    if (deckTotalCount() === 0) return;
    if (!clearDeckArmed) {
      clearDeckArmed = true;
      el.deckClear.textContent = "再次点击确认";
      window.clearTimeout(clearDeckTimer);
      clearDeckTimer = window.setTimeout(restoreClearDeckLabel, 3200);
      return;
    }
    state.deck.main = {};
    state.deck.extra = {};
    state.deck.side = {};
    afterDeckChange(null);
    showToast("卡组已清空");
    restoreClearDeckLabel();
  }

  function restoreClearDeckLabel() {
    clearDeckArmed = false;
    if (el.deckClear) el.deckClear.textContent = "清空卡组";
    window.clearTimeout(clearDeckTimer);
  }

  /* ========================================================================
     Ban list
     ======================================================================== */

  function updateBanCounts() {
    if (!state.banlist) return;
    const groups = state.banlist.groups || {};
    el.banCountForbidden.textContent = String((groups.forbidden || []).length);
    el.banCountLimited.textContent = String((groups.limited || []).length);
    el.banCountSemi.textContent = String((groups.semi || []).length);
  }

  function renderBanlist() {
    if (!state.banlist) return;
    const ids = state.banlist.groups?.[state.banGroup] || [];
    let cards = ids.map((id) => state.cardById.get(id)).filter(Boolean);
    if (state.banQuery.trim()) {
      const query = norm(state.banQuery);
      cards = cards.filter((card) => card._names.includes(query) || card._hay.includes(query));
    }
    state.banCards = cards;

    $$(".ban-tab").forEach((tab) => {
      const active = tab.dataset.banGroup === state.banGroup;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    const status = state.banGroup;
    el.banlistIntro.innerHTML = `<span>${BAN_LABELS[status]}卡 · ${BAN_DESCRIPTIONS[status]}</span><span>共 ${formatNumber(cards.length)} 张</span>`;
    el.banEmpty.hidden = cards.length > 0;
    el.banGrid.hidden = cards.length === 0;
    el.banGrid.innerHTML = cards
      .map(
        (card) => `<button type="button" class="ban-row" data-ban-id="${card.id}" role="listitem">
          <span class="ban-thumb"><img src="${imageUrl(card, "thumb").replace("/fw/300/quality/82", "/fw/150/quality/70")}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
          <span class="ban-row-body"><span class="ban-row-name">${escapeHtml(card.name)}</span><small>#${card.id} · ${escapeHtml(card.attr || KIND_LABELS[card.kind])}${card.race ? ` / ${escapeHtml(card.race)}` : ""}</small></span>
          <span class="ban-status ${status}">${BAN_LABELS[status]}</span>
        </button>`
      )
      .join("");
    $$(".ban-thumb img", el.banGrid).forEach((img) => {
      img.addEventListener("error", () => {
        if (img.dataset.fallback === "1") {
          img.remove();
          return;
        }
        img.dataset.fallback = "1";
        img.src = "assets/card-back.svg";
      });
    });
  }

  function bindBanlistEvents() {
    $$(".ban-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        if (state.banGroup === tab.dataset.banGroup) return;
        state.banGroup = tab.dataset.banGroup;
        renderBanlist();
      });
    });

    el.banSearchInput.addEventListener("input", () => {
      state.banQuery = el.banSearchInput.value;
      window.clearTimeout(banTimer);
      banTimer = window.setTimeout(renderBanlist, 150);
    });

    el.banGrid.addEventListener("click", (event) => {
      const row = event.target.closest("[data-ban-id]");
      if (!row) return;
      openDetail(Number(row.dataset.banId), state.banCards);
    });
  }

  /* ========================================================================
     Views & global interactions
     ======================================================================== */

  function setView(view, { focusSearch = false } = {}) {
    if (!el.views[view] || state.view === view) {
      if (focusSearch) focusSearchInput();
      return;
    }
    state.view = view;
    Object.entries(el.views).forEach(([name, node]) => {
      const active = name === view;
      node.hidden = !active;
      node.classList.toggle("is-active", active);
    });
    el.navLinks.forEach((link) => {
      const active = link.dataset.viewTarget === view;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (view === "favorites") renderFavorites();
    if (view === "deck") renderDeck();
    if (view === "banlist") {
      renderBanlist();
      updateBanCounts();
    }
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    if (focusSearch) {
      window.setTimeout(focusSearchInput, 80);
    }
  }

  function focusSearchInput() {
    if (state.detailOpen || !el.filterDrawer.hidden) return;
    if (state.view !== "search") setView("search");
    el.searchInput.focus({ preventScroll: false });
  }

  function bindViewEvents() {
    el.navLinks.forEach((link) => {
      link.addEventListener("click", () => setView(link.dataset.viewTarget));
    });
    $$("[data-go-search]").forEach((node) => {
      node.addEventListener("click", (event) => {
        event.preventDefault();
        setView("search", { focusSearch: true });
      });
    });
  }

  function bindKeyboardEvents() {
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (state.detailOpen) {
          event.preventDefault();
          closeDetail();
          return;
        }
        if (!el.filterDrawer.hidden) {
          event.preventDefault();
          closeFilters();
          return;
        }
      }

      if (
        event.key === "/" &&
        !isTypingTarget(event.target) &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        focusSearchInput();
        return;
      }

      if (state.detailOpen && !isTypingTarget(event.target)) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          navigateDetail(-1);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          navigateDetail(1);
          return;
        }
      }

      if (event.key === "Tab") {
        if (state.detailOpen) {
          trapFocus(el.detailPanel, event);
        } else if (!el.filterDrawer.hidden) {
          trapFocus(el.filterDrawer, event);
        }
      }
    });
  }

  function trapFocus(container, event) {
    if (!container) return;
    const focusables = $$(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      container
    ).filter((node) => node.offsetParent !== null && !node.hasAttribute("hidden"));
    if (!focusables.length) {
      event.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function isTypingTarget(target) {
    if (!(target instanceof HTMLElement)) return false;
    return (
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT" ||
      target.isContentEditable
    );
  }

  function setBodyLock(name, lock) {
    if (lock) locks.add(name);
    else locks.delete(name);
    document.body.classList.toggle("is-locked", locks.size > 0);
  }

  function updatePageInert() {
    const background = [el.siteHeader, document.querySelector("main"), document.querySelector(".site-footer")].filter(Boolean);
    const shouldInert = state.detailOpen || !el.filterDrawer.hidden;
    background.forEach((node) => {
      if (shouldInert) node.setAttribute("inert", "");
      else node.removeAttribute("inert");
    });
  }

  function scrollToArchive() {
    el.archive.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }

  /* ========================================================================
     URL state
     ======================================================================== */

  function readUrlState() {
    const params = new URLSearchParams(location.search);
    state.query = (params.get("q") || "").trim();
    el.searchInput.value = state.query;
    const kind = params.get("kind");
    if (["monster", "spell", "trap"].includes(kind)) state.kind = kind;
  }

  function syncUrlState() {
    const params = new URLSearchParams();
    if (state.query) params.set("q", state.query);
    if (state.kind !== "all") params.set("kind", state.kind);
    const queryString = params.toString();
    const base = `${location.pathname}${queryString ? `?${queryString}` : ""}`;
    const hash = state.detailOpen && state.currentDetail ? `#card/${state.currentDetail.id}` : "";
    try {
      history.replaceState(null, "", `${base}${hash}`);
    } catch {
      // Some embedded browsers disallow history mutation; search still works.
    }
  }

  /* ========================================================================
     Utilities & bindings
     ======================================================================== */

  function bindEvents() {
    bindSearchEvents();
    bindFilterEvents();
    bindDetailEvents();
    bindFavoriteEvents();
    bindDeckEvents();
    bindBanlistEvents();
    bindViewEvents();
    bindKeyboardEvents();
    bindGlobalImageSafety();
  }

  function bindGlobalImageSafety() {
    // Any image that fails twice gets a visible neutral state instead of the
    // browser's broken-image glyph.
    document.addEventListener(
      "error",
      (event) => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        if (img.dataset.fallback === "1") {
          img.style.opacity = "0";
        }
      },
      true
    );
  }

  function emptyFilters() {
    return {
      attr: "",
      race: "",
      tag: "",
      levelMin: "",
      levelMax: "",
      atkMin: "",
      atkMax: "",
    };
  }

  function populateLevelOptions() {
    const levels = [...new Set(state.cards.map((card) => card.lvl).filter((level) => Number.isInteger(level)))];
    const maxLevel = Math.max(12, ...levels);
    const options = ['<option value="">不限</option>'];
    for (let level = 1; level <= maxLevel; level += 1) {
      options.push(`<option value="${level}">${level}</option>`);
    }
    el.levelMin.innerHTML = options.join("");
    el.levelMax.innerHTML = options.join("");
  }

  function norm(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[‐‑‒–—―－]/g, "-")
      .replace(/[·・]/g, " ")
      .replace(/[_/\\|,，。；;、]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function loose(value) {
    return norm(value).replace(/[\s\-:：.。"'“”‘’()（）[\]【】「」《》<>!！?？]/g, "");
  }

  function unique(values) {
    const seen = new Set();
    const result = [];
    for (const value of values) {
      const text = String(value ?? "").trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        result.push(text);
      }
    }
    return result;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        default:
          return "&#39;";
      }
    });
  }

  function formatEffect(text) {
    const escaped = escapeHtml(text || "").replace(/\n{3,}/g, "\n\n");
    return escaped.replace(/「([^」\n]{1,60})」/g, '<span class="term">「$1」</span>');
  }

  function prettyDate(dateString) {
    if (!dateString) return "—";
    return String(dateString).replaceAll("-", ".");
  }

  function showToast(message, type = "info") {
    window.clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.className = `toast${type === "error" ? " is-error" : ""}`;
    // Force a restyle so repeated toasts animate cleanly.
    void el.toast.offsetWidth;
    el.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      el.toast.classList.remove("is-visible");
    }, 2600);
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch((error) => {
        console.warn("[Duel Codex] Service worker registration failed:", error);
      });
    });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to the legacy path.
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.top = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      textarea.remove();
      return ok;
    } catch {
      return false;
    }
  }

})();

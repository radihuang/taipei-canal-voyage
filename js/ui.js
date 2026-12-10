import * as THREE from "three";
import { renderCertificate, shareBlob, downloadBlob } from "./certificate.js";
import { WORLD_CONFIG, BOAT_TIERS, TIME_PRESETS, DISTRICT_GRID, DISTRICTS, LANDMARKS, TREE_NAMES, TREE_GAME_UNLOCK_SCORE, blockIndexAt } from "./config.js";

export class GameUI {
  constructor({ onSelectTime, onSelectBoat }) {
    this.scoreEl = document.getElementById("score-val");
    this.friendsEl = document.getElementById("friends-val");
    this.nextLabelEl = document.getElementById("next-tier-label");
    this.nextProgEl = document.getElementById("next-tier-progress");
    this.progressFill = document.getElementById("progress-fill");
    this.locationTag = document.getElementById("location-tag");

    this.interactBar = document.getElementById("interact-bar");
    this.nearbyType = document.getElementById("nearby-boat-type");
    this.nearbyName = document.getElementById("nearby-name");
    this.interactHint = document.getElementById("interact-hint");

    this.passengerBanner = document.getElementById("passenger-banner");
    this.passengerText = document.getElementById("passenger-text");

    this.btnGreet = document.getElementById("btn-greet");
    this.btnBoard = document.getElementById("btn-board");
    this.boardIcon = document.getElementById("board-icon");
    this.boardLabel = document.getElementById("board-label");

    this.bubblesLayer = document.getElementById("bubbles-layer");
    this.treasureLayer = document.getElementById("treasure-layer");
    this.toastContainer = document.getElementById("toast-container");

    this.minimapCanvas = document.getElementById("minimap");
    this.minimapCtx = this.minimapCanvas.getContext("2d");

    this.passengerCountEl = document.getElementById("passenger-count");
    this.passengerDestsEl = document.getElementById("passenger-dests");
    this.passengerDomMap = new Map();

    this.knowledgeEl = document.getElementById("knowledge-card");
    this.knowledgeEyebrowEl = document.getElementById("knowledge-eyebrow");
    this.knowledgeImageEl = document.getElementById("knowledge-image");
    this.knowledgeTitleEl = document.getElementById("knowledge-title");
    this.knowledgeBodyEl = document.getElementById("knowledge-body");
    this.knowledgeSourcesEl = document.getElementById("knowledge-sources");
    this.knowledgeTimer = null;
    document.getElementById("knowledge-close").addEventListener("click", () => this.hideKnowledgeCard());

    this.collection = null; // initCollection 之後才有
    this.collectionBtn = document.getElementById("collection-btn");
    this.collectionCountEl = document.getElementById("collection-count");
    this.collectionEl = document.getElementById("collection-overlay");
    this.collectionProgressEl = document.getElementById("collection-progress");
    this.collectionGridEl = document.getElementById("collection-grid");
    this.collectionDetailEl = document.getElementById("collection-detail");
    this.collectionFooterEl = document.getElementById("collection-footer");
    this.collectionClearBtn = document.getElementById("collection-clear");
    this.collectionClearArmed = false;
    this.collectionBtn.addEventListener("click", () => this.openCollection());
    document.getElementById("collection-close").addEventListener("click", () => this.closeCollection());
    document.getElementById("collection-back").addEventListener("click", () => this._showCollectionGrid());
    this.collectionClearBtn.addEventListener("click", () => this._onClearClick());
    this.collectionEl.addEventListener("click", (e) => {
      if (e.target === this.collectionEl) this.closeCollection();
    });
    // 收藏冊開著時，按鍵不傳給遊戲（否則在卡片上按 Enter 會同時觸發登船）
    this.collectionEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.closeCollection();
      // 方向鍵左右翻頁（看單張卡時不翻）
      if (!this.collectionGridEl.classList.contains("hidden")) {
        if (e.key === "ArrowLeft") this._turnCollectionPage(-1);
        if (e.key === "ArrowRight") this._turnCollectionPage(1);
      }
      e.stopPropagation();
    });
    // 手機左右滑翻頁：水平位移夠大、且比垂直位移大才算
    let swipeStart = null;
    this.collectionGridEl.addEventListener("touchstart", (e) => {
      swipeStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    this.collectionGridEl.addEventListener("touchend", (e) => {
      if (!swipeStart) return;
      const dx = e.changedTouches[0].clientX - swipeStart.x;
      const dy = e.changedTouches[0].clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) this._turnCollectionPage(dx < 0 ? 1 : -1);
    }, { passive: true });

    this.npcDomMap = new Map();
    this.playerBubbleEl = this._createBubbleEl();
    this.playerBubbleTimer = 0;

    // 時段按鈕：還沒解鎖的由 onSelectTime 回 false，畫面不換
    document.querySelectorAll(".time-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (onSelectTime(btn.dataset.time) === false) return;
        document.querySelectorAll(".time-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    // 船隻切換按鈕
    document.querySelectorAll(".boat-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const tier = Number(pill.dataset.tier);
        onSelectBoat(tier);
      });
    });

    // 開始畫面：登船啟航，或先看一步一步的登船須知
    const overlay = document.getElementById("welcome-overlay");
    const start = () => {
      if (!overlay || overlay.classList.contains("fade-out")) return;
      overlay.classList.add("fade-out");
      setTimeout(() => overlay.remove(), 480);
    };
    document.getElementById("start-btn")?.addEventListener("click", start);
    document.getElementById("guide-skip")?.addEventListener("click", start);
    this._bindGuide(start);

    this._bindPanelToggle();
  }

  _bindGuide(start) {
    const guide = document.getElementById("guide");
    if (!guide) return;
    const choices = document.getElementById("welcome-choices");
    const desc = document.querySelector(".welcome-desc");
    const prevBtn = document.getElementById("guide-prev");
    const nextBtn = document.getElementById("guide-next");
    const dots = document.getElementById("guide-dots");
    dots.replaceChildren(...GUIDE_STEPS.map(() => document.createElement("span")));
    let step = 0;

    const render = () => {
      const s = GUIDE_STEPS[step];
      const last = step === GUIDE_STEPS.length - 1;
      document.getElementById("guide-progress").textContent = `登船須知 ${step + 1} / ${GUIDE_STEPS.length}`;
      document.getElementById("guide-icon").textContent = s.icon;
      document.getElementById("guide-title").textContent = s.title;
      document.getElementById("guide-text").textContent = s.text;
      [...dots.children].forEach((d, i) => d.classList.toggle("active", i === step));
      prevBtn.textContent = step === 0 ? "返回" : "上一步";
      nextBtn.textContent = last ? "登船啟航" : "下一步";
      nextBtn.classList.toggle("is-final", last);
      document.getElementById("guide-skip").classList.toggle("hidden", last);
    };

    document.getElementById("guide-btn")?.addEventListener("click", () => {
      step = 0;
      choices.classList.add("hidden");
      desc?.classList.add("hidden");
      guide.classList.remove("hidden");
      render();
      nextBtn.focus();
    });
    prevBtn.addEventListener("click", () => {
      if (step === 0) {
        guide.classList.add("hidden");
        choices.classList.remove("hidden");
        desc?.classList.remove("hidden");
        document.getElementById("guide-btn").focus();
        return;
      }
      step--;
      render();
    });
    nextBtn.addEventListener("click", () => {
      if (step === GUIDE_STEPS.length - 1) return start();
      step++;
      render();
    });
  }

  // 左上面板的「知識卡」與換船按鈕可以收起來，少擋一點畫面；收合狀態記在瀏覽器
  _bindPanelToggle() {
    const btn = document.getElementById("panel-toggle");
    const extras = document.getElementById("panel-extras");
    if (!btn || !extras) return;
    const KEY = "taipei-canal-voyage:panel-collapsed";
    const apply = (collapsed) => {
      extras.classList.toggle("hidden", collapsed);
      btn.setAttribute("aria-expanded", String(!collapsed));
      btn.textContent = collapsed ? "📖 知識卡・⛵ 換船 ▾" : "收起知識卡與船 ▴";
    };
    let collapsed = false;
    try {
      collapsed = localStorage.getItem(KEY) === "1";
    } catch {
      // 無痕模式讀不到就用預設（展開）
    }
    apply(collapsed);
    btn.addEventListener("click", () => {
      collapsed = !collapsed;
      apply(collapsed);
      try {
        localStorage.setItem(KEY, collapsed ? "1" : "0");
      } catch {
        // 存不進去就只在這一局有效
      }
    });
  }

  _createBubbleEl() {
    const el = document.createElement("div");
    el.className = "speech-bubble hidden";
    this.bubblesLayer.appendChild(el);
    return el;
  }

  showPlayerBubble(text, duration = 2.6) {
    this.playerBubbleEl.textContent = text;
    this.playerBubbleEl.classList.remove("hidden");
    this.playerBubbleTimer = duration;
  }

  showToast(message, { soft = false } = {}) {
    const el = document.createElement("div");
    el.className = soft ? "toast soft" : "toast";
    el.textContent = message;
    this.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.35s ease";
      setTimeout(() => el.remove(), 360);
    }, 2800);
  }

  setNightTheme(isNight) {
    document.body.classList.toggle("theme-night", isNight);
  }

  updateStats({ score, friendsCount, currentTier, maxUnlockedTier }) {
    this.scoreEl.textContent = score;
    this.friendsEl.textContent = friendsCount;

    const nextTier = BOAT_TIERS.find((t) => t.id > maxUnlockedTier);
    if (nextTier) {
      const prevThreshold = BOAT_TIERS[maxUnlockedTier].unlockScore;
      const pct = Math.min(
        100,
        Math.max(0, ((score - prevThreshold) / (nextTier.unlockScore - prevThreshold)) * 100)
      );
      this.nextLabelEl.textContent = `距離 ${nextTier.name}`;
      this.nextProgEl.textContent = `${score} / ${nextTier.unlockScore}`;
      this.progressFill.style.width = `${pct}%`;
    } else {
      this.nextLabelEl.textContent = "已解鎖全部船艦！";
      this.nextProgEl.textContent = "滿級船長 ⚓";
      this.progressFill.style.width = "100%";
    }

    document.querySelectorAll(".time-btn").forEach((btn) => {
      const preset = TIME_PRESETS[btn.dataset.time];
      const unlocked = score >= preset.unlockScore;
      btn.classList.toggle("locked", !unlocked);
      const label = unlocked ? preset.label : `${preset.label}（累積 ${preset.unlockScore} 分解鎖）`;
      btn.setAttribute("aria-label", label);
      btn.title = label;
    });

    document.querySelectorAll(".boat-pill").forEach((pill) => {
      const t = Number(pill.dataset.tier);
      const info = BOAT_TIERS[t];
      const unlocked = t <= maxUnlockedTier;
      pill.classList.toggle("locked", !unlocked);
      pill.classList.toggle("active", t === currentTier);
      pill.querySelector(".pill-name").textContent = unlocked
        ? info.shortName
        : `🔒 ${info.shortName}`;
    });
  }

  updateInteraction({ nearestNpc, boardedNpc }) {
    if (boardedNpc) {
      this.passengerBanner.classList.remove("hidden");
      this.passengerText.textContent = `正在搭乘「${boardedNpc.name}」的${boardedNpc.tierInfo.shortName}（你的橘船已暫時收起）`;
      this.btnBoard.disabled = false;
      this.btnBoard.classList.add("boarding-active");
      this.btnBoard.classList.remove("ready");
      this.boardIcon.textContent = "🛶";
      this.boardLabel.textContent = "下船自駕";
    } else {
      this.passengerBanner.classList.add("hidden");
      this.btnBoard.classList.remove("boarding-active");
      this.boardIcon.textContent = "⛵";
      this.boardLabel.textContent = "搭便車";

      if (nearestNpc && nearestNpc.tierInfo.canBeBoarded) {
        this.btnBoard.disabled = false;
        this.btnBoard.classList.add("ready");
      } else {
        this.btnBoard.disabled = true;
        this.btnBoard.classList.remove("ready");
      }
    }

    // 交朋友按鈕
    if (nearestNpc) {
      this.btnGreet.disabled = false;
      this.btnGreet.classList.add("ready");
      this.interactBar.classList.remove("hidden");
      this.nearbyType.textContent = nearestNpc.tierInfo.shortName;
      this.nearbyName.textContent = nearestNpc.name + (nearestNpc.friended ? " ♥" : "");

      if (boardedNpc && boardedNpc.id === nearestNpc.id) {
        this.interactHint.textContent = "按 Space 聊天互動 · 按 E 下船開自己的橘船";
      } else if (nearestNpc.tierInfo.canBeBoarded) {
        this.interactHint.textContent = "按 Space 交朋友 · 按 E 登船搭便車";
      } else {
        this.interactHint.textContent = "按 Space 交朋友（單人 SUP 無法共乘）";
      }
    } else {
      this.btnGreet.disabled = true;
      this.btnGreet.classList.remove("ready");
      this.interactBar.classList.add("hidden");
    }
  }

  // 顯示「行政區｜運河」與該運河的行道樹，回傳目前行政區
  updateLocationName(pos) {
    const { ix, iz } = blockIndexAt(pos.x, pos.z);
    const district = DISTRICT_GRID[iz][ix];

    let ew = WORLD_CONFIG.ewCanals[0];
    let minEw = Infinity;
    for (const c of WORLD_CONFIG.ewCanals) {
      const d = Math.abs(pos.z - c.z);
      if (d < minEw) {
        minEw = d;
        ew = c;
      }
    }

    let ns = WORLD_CONFIG.nsCanals[0];
    let minNs = Infinity;
    for (const c of WORLD_CONFIG.nsCanals) {
      const d = Math.abs(pos.x - c.x);
      if (d < minNs) {
        minNs = d;
        ns = c;
      }
    }

    let canalText;
    let trees;
    if (minEw < 9 && minNs < 9) {
      canalText = `${ew.name.replace("運河", "")} × ${ns.name.replace("運河", "")}`;
      trees = [...new Set([...ew.trees, ...ns.trees])];
    } else if (minEw < minNs) {
      canalText = ew.name;
      trees = ew.trees;
    } else {
      canalText = ns.name;
      trees = ns.trees;
    }

    this.currentTrees = trees;
    const text = `${district}區｜${canalText}`;
    const treeText = `行道樹：${trees.map((k) => TREE_NAMES[k]).join("、")}`;
    if (text !== this._lastLocation || treeText !== this._lastTrees) {
      this._lastLocation = text;
      this._lastTrees = treeText;
      this.locationTag.textContent = text;
      const sub = document.createElement("span");
      sub.className = "location-trees";
      sub.textContent = treeText;
      this.locationTag.appendChild(sub);
    }
    return district;
  }

  updateFloatingLabels(dt, camera, playerWorldPos, npcs, nearestNpc) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();

    // 玩家對話泡泡
    if (this.playerBubbleTimer > 0) {
      this.playerBubbleTimer = Math.max(0, this.playerBubbleTimer - dt);
      proj.copy(playerWorldPos);
      proj.y += 3.5;
      proj.project(camera);
      if (proj.z < 1) {
        this.playerBubbleEl.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        this.playerBubbleEl.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
      if (this.playerBubbleTimer <= 0) {
        this.playerBubbleEl.classList.add("hidden");
      }
    }

    // NPC 名牌與對話泡泡
    for (const npc of npcs) {
      let dom = this.npcDomMap.get(npc.id);
      if (!dom) {
        const tag = document.createElement("div");
        tag.className = "npc-tag hidden";
        const bubble = document.createElement("div");
        bubble.className = "speech-bubble hidden";
        this.bubblesLayer.appendChild(tag);
        this.bubblesLayer.appendChild(bubble);
        dom = { tag, bubble };
        this.npcDomMap.set(npc.id, dom);
      }

      const dist = playerWorldPos.distanceTo(npc.boat.group.position);
      const showTag = dist < 34 || npc.friended || (nearestNpc && nearestNpc.id === npc.id);
      const showBubble = npc.bubbleTimer > 0 && dist < 55;

      if (!showTag && !showBubble) {
        dom.tag.classList.add("hidden");
        dom.bubble.classList.add("hidden");
        continue;
      }

      proj.copy(npc.boat.group.position);
      proj.y += npc.tier === 2 ? 5.6 : npc.tier === 1 ? 4.2 : 2.6;
      proj.project(camera);

      if (proj.z >= 1 || proj.x < -1.1 || proj.x > 1.1 || proj.y < -1.1 || proj.y > 1.1) {
        dom.tag.classList.add("hidden");
        dom.bubble.classList.add("hidden");
        continue;
      }

      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;

      if (showBubble) {
        dom.bubble.textContent = npc.bubbleText;
        dom.bubble.style.left = `${sx}px`;
        dom.bubble.style.top = `${sy - 18}px`;
        dom.bubble.classList.remove("hidden");
        dom.tag.classList.add("hidden");
      } else {
        dom.bubble.classList.add("hidden");
        dom.tag.textContent = (npc.friended ? "♥ " : "") + npc.name;
        dom.tag.classList.toggle("friended", npc.friended);
        dom.tag.style.left = `${sx}px`;
        dom.tag.style.top = `${sy}px`;
        dom.tag.classList.remove("hidden");
      }
    }
  }

  // 載客狀態：船上人數與各目的地
  updatePassengerStatus(groups, count, capacity) {
    const countText = capacity === 0
      ? "🙋 升級帆船即可載客"
      : `🙋 乘客 ${count} / ${capacity}`;
    const destText = groups.map((g) => `→ ${g.dest.label}${g.count > 1 ? ` ×${g.count}` : ""}`).join("　");
    if (countText !== this._lastPCount) {
      this._lastPCount = countText;
      this.passengerCountEl.textContent = countText;
    }
    if (destText !== this._lastPDests) {
      this._lastPDests = destText;
      this.passengerDestsEl.textContent = destText;
    }
  }

  // 岸邊等船的乘客頭上顯示目的地
  updatePassengerLabels(camera, playerPos, waiting, canCarry) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();
    const alive = new Set();

    for (const p of waiting) {
      alive.add(p.id);
      let el = this.passengerDomMap.get(p.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "npc-tag passenger-tag hidden";
        this.bubblesLayer.appendChild(el);
        this.passengerDomMap.set(p.id, el);
      }

      const pos = p.model.position;
      const dist = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
      proj.set(pos.x, pos.y + 1.9, pos.z).project(camera);
      const offscreen = proj.z >= 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05;
      if (dist > 70 || offscreen) {
        el.classList.add("hidden");
        continue;
      }

      const text = `想去${p.dest.label}`;
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle("locked", !canCarry);
      el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
      el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      el.classList.remove("hidden");
    }

    // 已上船或消失的乘客，移除標籤
    for (const [id, el] of this.passengerDomMap) {
      if (!alive.has(id)) {
        el.remove();
        this.passengerDomMap.delete(id);
      }
    }
  }

  // 送達知識卡：全部用 textContent／href 組裝，不用 innerHTML
  showKnowledgeCard(card, { collected, total, isNew }, license) {
    const isTree = Boolean(card.species);
    const isAnimal = Boolean(card.image) && !isTree;
    const isBuilding = Boolean(card.district);
    const label = isTree
      ? isNew ? "發現台北行道樹！" : "台北行道樹"
      : isAnimal
      ? isNew ? "發現台灣動物！" : "台灣動物"
      : isBuilding
        ? isNew ? "發現台北建築！" : "台北建築"
        : isNew ? "新知識卡" : "知識卡";
    this.knowledgeEyebrowEl.textContent = `${label} ${collected} / ${total}`;
    setCardImage(this.knowledgeImageEl, card);
    this.knowledgeTitleEl.textContent = card.title;
    this.knowledgeBodyEl.textContent = card.body;
    renderFacts(document.getElementById("knowledge-facts"), card);

    this._renderSources(this.knowledgeSourcesEl, card, license);

    this.knowledgeEl.classList.remove("hidden");
    clearTimeout(this.knowledgeTimer);
    this.knowledgeTimer = setTimeout(() => this.hideKnowledgeCard(), 14000);
  }

  hideKnowledgeCard() {
    clearTimeout(this.knowledgeTimer);
    this.knowledgeEl.classList.add("hidden");
  }

  _renderSources(ul, card, license) {
    ul.replaceChildren();
    const addLink = (prefix, src) => {
      const li = document.createElement("li");
      li.append(prefix);
      const a = document.createElement("a");
      a.href = src.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = src.label;
      li.append(a);
      ul.append(li);
    };
    card.sources.forEach((src, i) => addLink(i === 0 ? "來源：" : "核對：", src));
    addLink("授權：", license);
  }

  // 知識卡收藏冊。collected 是 main.js 那份 Set，這裡只讀，清空交給 onClear。
  initCollection({ cards, license, collected, onClear }) {
    this.collection = { cards, license, collected, onClear };
    this.updateCollectionCount();
  }

  updateCollectionCount() {
    // HUD 只算計入破關的卡；建築卡、行道樹卡在收藏冊裡另外計數
    const core = coreKeys(this.collection.cards);
    this.collectionCountEl.textContent = `${countCollected(core, this.collection.collected)} / ${core.length}`;
  }

  openCollection() {
    if (!this.collection) return;
    this.hideKnowledgeCard();
    this.collectionPage = 0;
    this._showCollectionGrid();
    this.collectionEl.classList.remove("hidden");
    document.getElementById("collection-close").focus();
  }

  closeCollection() {
    this.collectionEl.classList.add("hidden");
    this._disarmClear();
    // 焦點不還給 HUD 按鈕：Enter 是登船鍵，留在按鈕上會被當成再點一次
    document.activeElement?.blur();
  }

  _showCollectionGrid() {
    const { cards, collected } = this.collection;
    const keys = Object.keys(cards);
    const core = coreKeys(cards);
    const coreGot = countCollected(core, collected);
    this.collectionProgressEl.textContent = `已收集 ${coreGot} / ${core.length} 張。送乘客到目的地、在岸邊的樹上尋寶都能解鎖。`;

    const sections = [
      { heading: "台北景點", keys: keys.filter((k) => !/^(animal|building|tree):/.test(k)) },
      { heading: "台灣動物", keys: keys.filter((k) => k.startsWith("animal:")) },
      { heading: "台北建築", note: "（不計入破關）", keys: keys.filter((k) => k.startsWith("building:")) },
      { heading: "台北行道樹", note: "（不計入破關）", keys: keys.filter((k) => k.startsWith("tree:")) }
    ];
    // 一區一頁，左右翻；看完單張卡回來停在同一頁
    const pages = sections.filter((s) => s.keys.length);
    this.collectionPageCount = pages.length;
    const page = Math.min(Math.max(this.collectionPage || 0, 0), pages.length - 1);
    this.collectionPage = page;
    const section = pages[page];
    const got = section.keys.filter((k) => collected.has(k)).length;
    const h = document.createElement("h3");
    h.className = "collection-section-heading";
    h.textContent = `${section.heading} ${got} / ${section.keys.length}${section.note || ""}`;
    const grid = document.createElement("div");
    grid.className = "collection-section-grid";
    for (const key of section.keys) grid.append(this._collectionTile(key, cards[key], collected.has(key)));
    this.collectionGridEl.replaceChildren(h, grid, this._collectionPager(pages, page));

    this.collectionClearBtn.disabled = collected.size === 0;
    document.getElementById("certificate-open").classList.toggle("hidden", coreGot < core.length);
    this.collectionGridEl.classList.remove("hidden");
    this.collectionProgressEl.classList.remove("hidden");
    this.collectionFooterEl.classList.remove("hidden");
    this.collectionDetailEl.classList.add("hidden");
  }

  // ===== 破關獎狀 =====
  initFinale({ getInfo }) {
    this.finale = { getInfo, blob: null, url: null };
    const overlay = document.getElementById("finale-overlay");
    const shareBtn = document.getElementById("finale-share");
    const downloadBtn = document.getElementById("finale-download");
    // 提示寫在面板裡：toast 疊在破關畫面底下會看不到
    const setStatus = (text) => (document.getElementById("finale-status").textContent = text);
    document.getElementById("finale-close").addEventListener("click", () => this.closeFinale());
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) this.closeFinale();
    });
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.closeFinale();
      e.stopPropagation();
    });
    document.getElementById("certificate-open").addEventListener("click", () => {
      this.closeCollection();
      this.showFinale();
    });
    downloadBtn.addEventListener("click", () => {
      if (!this.finale.blob) return;
      downloadBlob(this.finale.blob);
      setStatus("獎狀已下載");
    });
    shareBtn.addEventListener("click", async () => {
      if (!this.finale.blob) return;
      const result = await shareBlob(this.finale.blob);
      if (result === "unsupported") {
        downloadBlob(this.finale.blob);
        setStatus("這個瀏覽器不能直接分享圖片，已改成下載獎狀");
      } else if (result === "cancelled") {
        setStatus("分享沒有完成。沒看到分享選單的話，改按「下載獎狀」");
      } else if (result?.error) {
        setStatus(`分享失敗（${result.error}），請改按「下載獎狀」`);
      } else {
        setStatus("");
      }
    });
  }

  async showFinale() {
    if (!this.finale) return;
    const info = this.finale.getInfo();
    const overlay = document.getElementById("finale-overlay");
    const img = document.getElementById("finale-image");
    const loading = document.getElementById("finale-loading");
    const buttons = [document.getElementById("finale-share"), document.getElementById("finale-download")];
    document.getElementById("finale-desc").textContent =
      `你收集了全部 ${info.total} 張知識卡：台北景點 ${info.placeCount} 張、台灣動物 ${info.animalCount} 張。`;
    this.hideKnowledgeCard();
    document.getElementById("finale-status").textContent = "";
    overlay.classList.remove("hidden");
    document.getElementById("finale-close").focus();

    buttons.forEach((b) => (b.disabled = true));
    loading.textContent = "獎狀製作中…";
    loading.classList.remove("hidden");
    img.classList.add("hidden");
    try {
      const blob = await renderCertificate(info);
      if (this.finale.url) URL.revokeObjectURL(this.finale.url);
      this.finale.blob = blob;
      this.finale.url = URL.createObjectURL(blob);
      img.src = this.finale.url;
      img.classList.remove("hidden");
      loading.classList.add("hidden");
      buttons.forEach((b) => (b.disabled = false));
    } catch (err) {
      loading.textContent = `獎狀製作失敗（${err?.message || err}），重新整理後到收藏冊按「查看獎狀」再試一次`;
    }
  }

  closeFinale() {
    document.getElementById("finale-overlay").classList.add("hidden");
    document.activeElement?.blur();
  }

  _collectionTile(key, card, isCollected) {
    const isAnimal = key.startsWith("animal:");
    const isBuilding = key.startsWith("building:");
    const isTree = key.startsWith("tree:");
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "collection-tile";
    const title = document.createElement("span");
    title.className = "collection-tile-title";
    const hint = document.createElement("span");
    hint.className = "collection-tile-hint";

    if (isCollected) {
      title.textContent = card.title;
      if (isAnimal || isTree) {
        tile.classList.add("has-image");
        const img = document.createElement("img");
        img.className = "collection-tile-image";
        img.alt = "";
        setCardImage(img, card);
        tile.prepend(img);
      } else if (isBuilding) {
        hint.textContent = `${card.district}區`;
      } else {
        // 地標卡的卡名就是地名，不重複寫
        const label = destLabel(key, card);
        hint.textContent = label === card.title ? "地標" : label;
      }
      tile.addEventListener("click", () => this._showCollectionDetail(key));
    } else {
      tile.classList.add("locked");
      tile.disabled = true;
      title.textContent = "？？？";
      if (isTree) {
        hint.textContent = `${TREE_GAME_UNLOCK_SCORE} 分解鎖翻牌遊戲後取得`;
      } else if (isAnimal) {
        hint.textContent = "在岸邊的樹上尋寶發現";
      } else if (isBuilding) {
        hint.textContent = `在${card.district}區的運河邊找找看`;
      } else {
        const name = document.createElement("span");
        name.className = "nowrap";
        name.textContent = `「${destLabel(key, card)}」`;
        hint.append("把乘客送到", name, "解鎖");
      }
    }
    const text = document.createElement("span");
    text.className = "collection-tile-text";
    text.append(title);
    if (hint.textContent) text.append(hint);
    tile.append(text);
    return tile;
  }

  _turnCollectionPage(step) {
    const next = (this.collectionPage || 0) + step;
    if (next < 0 || next >= this.collectionPageCount) return;
    this.collectionPage = next;
    this._showCollectionGrid();
  }

  _collectionPager(pages, page) {
    const nav = document.createElement("nav");
    nav.className = "collection-pager";
    nav.setAttribute("aria-label", "收藏冊翻頁");
    // 箭頭用 CSS 畫，不用「‹ ›」字元：字元在字型裡位置偏低，按鈕裡看起來沉在下面
    const arrow = (step, label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `collection-pager-arrow ${step < 0 ? "prev" : "next"}`;
      b.setAttribute("aria-label", label);
      b.disabled = page + step < 0 || page + step >= pages.length;
      b.addEventListener("click", () => this._turnCollectionPage(step));
      return b;
    };
    const dots = document.createElement("span");
    dots.className = "collection-pager-dots";
    pages.forEach((p, i) => {
      const d = document.createElement("button");
      d.type = "button";
      d.className = "collection-pager-dot";
      d.classList.toggle("active", i === page);
      d.setAttribute("aria-label", `第 ${i + 1} 頁：${p.heading}`);
      if (i === page) d.setAttribute("aria-current", "page");
      d.addEventListener("click", () => {
        this.collectionPage = i;
        this._showCollectionGrid();
      });
      dots.append(d);
    });
    nav.append(arrow(-1, "上一頁"), dots, arrow(1, "下一頁"));
    return nav;
  }

  _showCollectionDetail(key) {
    const { cards, license } = this.collection;
    const card = cards[key];
    setCardImage(document.getElementById("collection-detail-image"), card);
    document.getElementById("collection-detail-title").textContent = card.title;
    document.getElementById("collection-detail-body").textContent = card.body;
    renderFacts(document.getElementById("collection-detail-facts"), card);
    this._renderSources(document.getElementById("collection-detail-sources"), card, license);
    this._disarmClear();
    this.collectionGridEl.classList.add("hidden");
    this.collectionProgressEl.classList.add("hidden");
    this.collectionFooterEl.classList.add("hidden");
    this.collectionDetailEl.classList.remove("hidden");
    document.getElementById("collection-back").focus();
  }

  // 清空要按兩次，避免誤觸；離開收藏冊或切到單張卡時重設
  _onClearClick() {
    if (!this.collectionClearArmed) {
      this.collectionClearArmed = true;
      this.collectionClearBtn.textContent = "確定清空？再按一次";
      this.collectionClearBtn.classList.add("armed");
      return;
    }
    this._disarmClear();
    this.collection.onClear();
    this.updateCollectionCount();
    this._showCollectionGrid();
  }

  _disarmClear() {
    this.collectionClearArmed = false;
    this.collectionClearBtn.textContent = "清空收藏";
    this.collectionClearBtn.classList.remove("armed");
  }

  // 岸邊樹上冒出的「！」：跟著樹的位置移動，點了交給 onTreasureClick
  updateTreasureMarks(camera, visible) {
    if (!this.treasureDomMap) this.treasureDomMap = new Map();
    this._updateMarks(camera, this.treasureDomMap, visible, (t) => [t.tree.x, t.tree.y + 6.2, t.tree.z], (t) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "treasure-mark";
      el.textContent = "！";
      el.setAttribute("aria-label", "樹上好像有動物，點一下看看");
      el.addEventListener("click", () => this.onTreasureClick?.(t.id));
      return el;
    });
  }

  // 街廓上方冒出的建築標記，點了交給 onBuildingClick
  updateBuildingMarks(camera, visible) {
    if (!this.buildingDomMap) this.buildingDomMap = new Map();
    this._updateMarks(camera, this.buildingDomMap, visible, (b) => [b.markX, b.markY, b.markZ], (b) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "treasure-mark building-mark";
      el.textContent = "🏛";
      el.setAttribute("aria-label", "這裡有一棟知名建築，點一下看看");
      el.addEventListener("click", () => this.onBuildingClick?.(b.key));
      return el;
    });
  }

  // 把世界座標上的標記投影到畫面上；visible 裡沒有的標記就移除
  _updateMarks(camera, domMap, visible, posOf, createEl) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();
    const alive = new Set();
    let safe = null;
    for (const t of visible) {
      alive.add(t.id);
      let el = domMap.get(t.id);
      if (!el) {
        el = createEl(t);
        this.treasureLayer.appendChild(el);
        domMap.set(t.id, el);
      }
      proj.set(...posOf(t)).project(camera);
      const offscreen = proj.z >= 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05;
      el.classList.toggle("hidden", offscreen);
      if (!offscreen) {
        // 手機畫面窄，標記常落在上方面板或下方搖桿底下，點不到；把標記夾回能點的範圍
        safe ??= this._treasureSafeArea();
        const x = Math.min(Math.max(((proj.x + 1) / 2) * w, safe.left), safe.right);
        const y = Math.min(Math.max(((1 - proj.y) / 2) * h, safe.top), safe.bottom);
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      }
    }
    for (const [id, el] of domMap) {
      if (!alive.has(id)) {
        el.remove();
        domMap.delete(id);
      }
    }
  }

  // 「！」可以放的範圍。標記是以底部中心對齊（translate -50%, -100%），高約 34px
  _treasureSafeArea() {
    const bottomOf = (sel) => document.querySelector(sel)?.getBoundingClientRect().bottom ?? 0;
    const topOf = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? window.innerHeight;
    const hudBottom = Math.max(bottomOf(".status-panel"), bottomOf(".right-column"));
    const controlsTop = Math.min(topOf(".joystick-zone"), topOf(".action-buttons"));
    return {
      left: 30,
      right: window.innerWidth - 30,
      top: hudBottom + 52,
      bottom: Math.max(hudBottom + 52, controlsTop - 14)
    };
  }

  // 小地圖：以玩家為中心顯示附近約 4 x 4 個街廓，並標出行政區名
  drawMinimap(playerPos, npcs, isNight, { waiting = [], destBlocks = [] } = {}) {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const view = 210; // 小地圖涵蓋的世界寬度
    const half = view / 2;
    const limit = WORLD_CONFIG.halfExtent + 4 - half;
    const cx = THREE.MathUtils.clamp(playerPos.x, -limit, limit);
    const cz = THREE.MathUtils.clamp(playerPos.z, -limit, limit);
    const scale = size / view;
    const toX = (x) => (x - cx + half) * scale;
    const toY = (z) => (z - cz + half) * scale;
    const k = size / 144; // 畫布解析度放大後，字與點跟著放大

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = isNight ? "#16304c" : "#5cb9c7";
    ctx.fillRect(0, 0, size, size);

    if (!this._districtCentroids) this._computeDistrictCentroids();

    // 街廓（依行政區上色，公園為綠色）
    const bSize = WORLD_CONFIG.blockHalfSize * 2 * scale;
    for (const b of this.blocks || []) {
      if (Math.abs(b.x - cx) > half + 20 || Math.abs(b.z - cz) > half + 20) continue;
      if (b.isPark) {
        ctx.fillStyle = isNight ? "#33594a" : "#96bfa6";
      } else {
        ctx.fillStyle = isNight ? "#34425e" : DISTRICTS[b.district].map;
      }
      ctx.fillRect(toX(b.x) - bSize / 2, toY(b.z) - bSize / 2, bSize, bSize);
    }

    // 船上乘客的目的地：橘色外框
    if (destBlocks.length) {
      ctx.lineWidth = 2.5 * k;
      ctx.strokeStyle = "#f26b3a";
      for (const b of destBlocks) {
        if (Math.abs(b.x - cx) > half + 20 || Math.abs(b.z - cz) > half + 20) continue;
        ctx.strokeRect(toX(b.x) - bSize / 2, toY(b.z) - bSize / 2, bSize, bSize);
      }
    }

    // 101 標記
    if (Math.abs(100 - cx) < half && Math.abs(50 - cz) < half) {
      ctx.fillStyle = isNight ? "#fff" : "#3f5a6b";
      ctx.font = `bold ${Math.round(10 * k)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("101", toX(101.5), toY(51.5) + 3 * k);
    }

    // 行政區名
    ctx.font = `bold ${Math.round(13 * k)}px 'Noto Sans TC', sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = isNight ? "rgba(10,20,40,0.85)" : "rgba(255,255,255,0.9)";
    ctx.fillStyle = isNight ? "#f3e9da" : "#4a3f39";
    for (const [name, [dx, dz]] of this._districtCentroids) {
      if (Math.abs(dx - cx) > half || Math.abs(dz - cz) > half) continue;
      ctx.strokeText(name, toX(dx), toY(dz) + 4 * k);
      ctx.fillText(name, toX(dx), toY(dz) + 4 * k);
    }

    // 岸邊等船的乘客：小橘方塊
    ctx.fillStyle = "#f5a65b";
    for (const p of waiting) {
      const pos = p.model.position;
      if (Math.abs(pos.x - cx) > half || Math.abs(pos.z - cz) > half) continue;
      ctx.fillRect(toX(pos.x) - 2.5 * k, toY(pos.z) - 2.5 * k, 5 * k, 5 * k);
    }

    // NPC 點
    for (const npc of npcs) {
      const p = npc.boat.group.position;
      if (Math.abs(p.x - cx) > half || Math.abs(p.z - cz) > half) continue;
      ctx.beginPath();
      ctx.arc(toX(p.x), toY(p.z), (npc.tier === 2 ? 3.5 : 2.6) * k, 0, Math.PI * 2);
      ctx.fillStyle = npc.friended ? "#ffd166" : "#ffffff";
      ctx.fill();
    }

    // 玩家橘點
    ctx.beginPath();
    ctx.arc(toX(playerPos.x), toY(playerPos.z), 4.8 * k, 0, Math.PI * 2);
    ctx.fillStyle = "#f26b3a";
    ctx.fill();
    ctx.lineWidth = 2 * k;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
  }

  setBlocks(blocks) {
    this.blocks = blocks;
    this._districtCentroids = null;
  }

  _computeDistrictCentroids() {
    const acc = new Map();
    for (const b of this.blocks || []) {
      const a = acc.get(b.district) || [0, 0, 0];
      a[0] += b.x;
      a[1] += b.z;
      a[2] += 1;
      acc.set(b.district, a);
    }
    this._districtCentroids = new Map(
      [...acc].map(([name, [sx, sz, n]]) => [name, [sx / n, sz / n]])
    );
  }
}

const GUIDE_STEPS = [
  { icon: "🕹️", title: "開船", text: "電腦用 WASD 或方向鍵；手機用左下角的搖桿。滾輪或雙指可以把視角拉近拉遠。" },
  {
    icon: "👋",
    title: "交朋友",
    text: `靠近河道上的其他船，按 Space 或點右下角的「交朋友」。交友分數累積到 ${BOAT_TIERS.slice(1).map((t) => `${t.unlockScore} 分解鎖${t.name}`).join("，")}。`
  },
  { icon: "⛵", title: "搭別人的船", text: "靠近帆船或海盜船，按 E 或點「搭便車」，就能收起自己的船、跳上對方甲板一起漂流。" },
  { icon: "🙋", title: "載客", text: "開帆船或海盜船時，靠近岸邊舉手的人就會上船。開到他頭上寫的目的地旁的運河就送達，路程越遠分數越高，還會拿到一張在地知識卡。" },
  { icon: "❗", title: "岸邊尋寶", text: "開到岸邊的樹旁時，樹上可能冒出「！」，點一下就會發現藏在樹上的台灣動物。" },
  { icon: "🌳", title: "行道樹翻牌", text: `交友分數到 ${TREE_GAME_UNLOCK_SCORE} 分，左上面板會出現「行道樹翻牌」。翻到一對一樣的牌，就能認識你現在這條運河的行道樹。` },
  { icon: "📖", title: "知識卡收藏冊", text: "左上面板的「📖 知識卡」隨時打開收藏冊。覺得面板擋畫面時，點面板下方的「收起知識卡與船」，要用再展開。" },
  {
    icon: "🌅",
    title: "解鎖時段",
    text: `一開始是正午。交友分數累積到 ${["dawn", "sunset", "night"].map((k) => `${TIME_PRESETS[k].unlockScore} 分解鎖${TIME_PRESETS[k].label}`).join("、")}，之後點右上角的圖示隨時切換，夜晚窗戶和橋燈會亮起來。`
  }
];

// 動物卡的圖；圖檔不在時整個藏起來，不留破圖
function setCardImage(img, card) {
  if (!card.image) {
    img.classList.add("hidden");
    img.removeAttribute("src");
    return;
  }
  img.classList.remove("hidden");
  img.alt = img.classList.contains("collection-tile-image") ? "" : card.title;
  img.onerror = () => img.classList.add("hidden");
  img.src = card.image;
}

// 計入破關的卡（建築卡、行道樹卡除外）與其中已收集的張數
function coreKeys(cards) {
  return Object.keys(cards).filter((k) => !k.startsWith("building:") && !k.startsWith("tree:"));
}

// 行道樹卡的海拔、葉、花、果、台北；其他卡沒有 facts 就藏起來
function renderFacts(dl, card) {
  dl.replaceChildren();
  dl.classList.toggle("hidden", !card.facts);
  for (const [label, text] of card.facts || []) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = text;
    dl.append(dt, dd);
  }
}
function countCollected(keys, collected) {
  return keys.filter((k) => collected.has(k)).length;
}

// 收藏冊上顯示的目的地名稱，與乘客頭上的字一致（同 passengers.js 的 label）
function destLabel(key, card) {
  if (key.startsWith("district:")) return `${key.slice("district:".length)}區`;
  const lm = Object.values(LANDMARKS).find((l) => `landmark:${l.key}` === key);
  return lm ? lm.name : card.title;
}

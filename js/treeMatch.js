// 行道樹翻牌：3×3，中間一格是這次要認識的樹（蓋著「？」），外圍 8 張是 4 對（簡圖、葉、花、果）。
// 翻到一對一樣的就過關，拿到這棵樹的知識卡。翻錯不扣分、不限次數。

export const PAIR_KINDS = ["image", "葉", "花", "果"];
const FACE_ICON = { 葉: "🍃", 花: "🌼", 果: "🌰" };
export const CENTER = 4;

// 回傳 9 格：CENTER 是中間那格，其他 8 格是洗過的 4 對
export function buildDeck(rng = Math.random) {
  const pairs = PAIR_KINDS.flatMap((k) => [k, k]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  const deck = [...pairs];
  deck.splice(CENTER, 0, "center");
  return deck;
}

export class TreeMatch {
  constructor({ onWin }) {
    this.onWin = onWin;
    this.overlay = document.getElementById("treegame-overlay");
    this.grid = document.getElementById("treegame-grid");
    this.status = document.getElementById("treegame-status");
    document.getElementById("treegame-close").addEventListener("click", () => this.close());
    this.overlay.addEventListener("click", (e) => {
      if (e.target === this.overlay) this.close();
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !this.overlay.classList.contains("hidden")) this.close();
    });
  }

  get isOpen() {
    return !this.overlay.classList.contains("hidden");
  }

  open(key, card) {
    this.key = key;
    this.card = card;
    this.flipped = [];
    this.locked = false;
    this.done = false;
    clearTimeout(this.timer);
    this.status.textContent = "翻開兩張一樣的牌，就能認識中間這棵樹";
    this.grid.replaceChildren();
    buildDeck().forEach((kind, i) => this.grid.append(this._cell(kind, i)));
    this.overlay.classList.remove("hidden");
  }

  close() {
    clearTimeout(this.timer);
    this.overlay.classList.add("hidden");
    document.activeElement?.blur();
  }

  _cell(kind, index) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "treegame-cell";
    btn.dataset.kind = kind;
    const back = document.createElement("span");
    back.className = "treegame-back";
    back.textContent = "？";
    const face = document.createElement("span");
    face.className = "treegame-face";
    if (kind === "image" || kind === "center") {
      const img = document.createElement("img");
      img.src = this.card.image;
      img.alt = kind === "center" ? this.card.title : "";
      face.append(img);
    } else {
      const icon = document.createElement("span");
      icon.className = "treegame-icon";
      icon.textContent = FACE_ICON[kind];
      face.append(icon, kind);
    }
    btn.append(back, face);
    if (index === CENTER) {
      btn.classList.add("center");
      btn.disabled = true;
      btn.setAttribute("aria-label", "這次要認識的樹");
    } else {
      btn.setAttribute("aria-label", "蓋著的牌");
      btn.addEventListener("click", () => this._flip(btn));
    }
    return btn;
  }

  _flip(btn) {
    if (this.locked || this.done || btn.classList.contains("open")) return;
    btn.classList.add("open");
    btn.setAttribute("aria-label", btn.dataset.kind === "image" ? "樹的簡圖" : btn.dataset.kind);
    this.flipped.push(btn);
    if (this.flipped.length < 2) return;

    const [a, b] = this.flipped;
    this.flipped = [];
    if (a.dataset.kind === b.dataset.kind) {
      this.done = true;
      a.classList.add("matched");
      b.classList.add("matched");
      this.grid.querySelector(".center").classList.add("open");
      this.status.textContent = `配對成功！是${this.card.title}`;
      this.timer = setTimeout(() => {
        this.close();
        this.onWin(this.key);
      }, 1300);
    } else {
      this.locked = true;
      this.status.textContent = "不一樣，再試一次";
      this.timer = setTimeout(() => {
        a.classList.remove("open");
        b.classList.remove("open");
        a.setAttribute("aria-label", "蓋著的牌");
        b.setAttribute("aria-label", "蓋著的牌");
        this.locked = false;
      }, 800);
    }
  }
}

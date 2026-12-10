// 台北建築卡：每棟建築固定在所屬行政區的一個街廓，船開到旁邊的運河上，街廓邊冒出標記，點了就收卡。
// 跟樹上尋寶不同，位置不會換；已收集的建築不再冒標記。
import { WORLD_CONFIG, DISTRICT_GRID } from "./config.js";

// 街廓中心到四周運河中線約 25，轉角約 35；開到街廓旁的運河上就算靠近
const REVEAL = 30;
// 標記離地高度：放在樓頂的話，鏡頭拉近時會跑出畫面
const MARK_HEIGHT = 8;

export class BuildingSpots {
  /**
   * @param cards KNOWLEDGE_CARDS
   * @param keys 建築卡 key（BUILDING_KEYS）
   * @param blockTop 街廓地面高度
   * @param isCollected (key) => 是否已收集
   */
  constructor(cards, keys, blockTop, isCollected) {
    this.isCollected = isCollected;
    this.markY = blockTop + MARK_HEIGHT;
    const c = WORLD_CONFIG.blockCenters;
    this.spots = keys.map((key) => {
      const card = cards[key];
      const [ix, iz] = card.block.split(",").map(Number);
      // 卡片寫的行政區跟街廓實際所在區不一致時直接報錯，免得建築被放到別區
      if (DISTRICT_GRID[iz]?.[ix] !== card.district) {
        throw new Error(`${key} 的 block ${card.block} 不在${card.district}區`);
      }
      return { id: key, key, x: c[ix], z: c[iz] };
    });
  }

  // 回傳現在該冒標記的建築；標記放在街廓上最靠近船的那一點
  update(playerPos) {
    const edge = WORLD_CONFIG.blockHalfSize - 3;
    const clamp = (v, c) => Math.min(Math.max(v, c - edge), c + edge);
    return this.spots
      .filter((s) => !this.isCollected(s.key) && Math.hypot(s.x - playerPos.x, s.z - playerPos.z) < REVEAL)
      .map((s) => ({ ...s, markX: clamp(playerPos.x, s.x), markY: this.markY, markZ: clamp(playerPos.z, s.z) }));
  }

  spotOf(key) {
    return this.spots.find((s) => s.key === key) || null;
  }
}

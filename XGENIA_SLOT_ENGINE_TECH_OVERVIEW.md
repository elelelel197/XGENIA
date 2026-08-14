## Xgenia slot Engine 技術概要

### 1. 系統定位

XGENIA 是以視覺化節點圖（node graph）為核心的 low-code 平台。slotEngine 是建立在 XGENIA Runtime 上的 slot game 範例，透過節點連線完成 Reel Strip 產生、Spin、得獎判定、彩金、Free Spins、統計與結果顯示。

### 2. 整體架構

```mermaid
flowchart LR
  Editor["XGENIA Editor\nElectron + React + TypeScript"] --> Project["project.json\nComponents / Nodes / Connections"]
  Project --> Runtime["XGENIA Runtime\nNodeContext + GraphModel"]
  Runtime --> Viewer["React Viewer\nDOM / Chart / Visual Nodes"]
  Runtime --> External["External Node Loader\n@xgenia/pro-nodes"]
  Runtime --> App["Running slotEngine"]
```

- **XGENIA Editor**：提供節點編輯、元件管理、連線與 Preview。
- **project.json**：專案的可攜式圖形資料，包含 components、roots、visualRoots、nodes、parameters 與 connections。
- **XGENIA Runtime**：載入 graph model、建立 node instance、傳遞資料埠與 signal，並管理更新週期。
- **XGENIA Viewer React**：將視覺節點渲染成 React UI，例如 Button、Text、Reel Visualizer、Distribution Chart。
- **External Module Loader**：載入額外節點。slotEngine 原始設計預期使用私有的 `@xgenia/pro-nodes`。

### 3. slotEngine 的主要元件

#### Generate Reel Strips

負責建立 Reel Strip：

1. `Generate Symbol Weights` 依 Weight Formula 產生每個 symbol 的相對權重。
2. `Reel Strips Generator` 依權重與 random seed 產生各 column 的 strip。
3. `Init Free Spins` 可在指定 blocked reels 中調整 Free Spins symbol。

#### Spin the Reels

1. `Weighted Reels` 從 Reel Strip 選擇 stop position。
2. 由 stop position 讀取每個 reel 的可視 row，形成目前畫面的 reels matrix。
3. `Calculate Free Spins States` 更新 capital、total bets、free spins 與 free-spin symbol 統計。

#### Check Spin Winnings

一般 Payline 模式使用：

```text
Check Wins → Calculate Winnings
```

Reel Ways 模式使用：

```text
Reel Ways Check Wins → Reel Ways Calculate Winnings
```

#### Spin Result / Spin Calculate

- `Spin Result` 封裝 reels、stop positions、winning lines、spin payout 與統計結果。
- `Spin Calculate` 更新 capital、total bets、total winnings、spin count 與 hits。
- `State Manager` 保存跨 Spin 的狀態。
- `Audit Trail Generator` 與 `Export Game Metrics` 負責記錄及輸出遊戲資料。

### 4. Spin 的資料流

```mermaid
flowchart TD
  A["Spin button / Do signal"] --> B["Spin the Reels"]
  B --> C["Weighted Reels"]
  C --> D["Reels + Stop Position List"]
  D --> E["Check Spin Winnings"]
  E --> F["Spin Winnings + Winning Lines"]
  F --> G["Spin Result"]
  G --> H["Spin Calculate"]
  H --> I["State Manager"]
  G --> J["Volatility Estimator"]
  D --> K["Reel Visualizer"]
```

XGENIA 的 signal port 用於觸發動作，例如 `Do`、`Done`；資料 port 用於傳遞 reels、numbers、arrays 或 objects。資料變更會標記下游 node dirty，signal 則啟動下一個節點的 calculation。

### 5. 主要數學規則

#### Weight Formula

`x` 是 symbol index，從 1 開始。公式輸出的是相對權重，不需要總和等於 1；runtime 會自動 normalization。

```text
Math.exp(-x / 15)
```

較大的 weight 代表 symbol 在 Reel Strip 上出現的機率較高。

#### Payline Hit

預設最少需要連續 `Min Consecutive Symbols` 個 symbol（通常為 3）。symbol 必須從左側 reel 開始連續匹配；Wild symbol 可替代其他 symbol。全 Wild 或全 Free Spins symbol 的 line 不視為一般 payline win。

#### Payout

有有效 winning line 且 paytable 存在對應 symbol / sequence length 時，payout 會依 bet amount、payline 數量與 paytable multiplier 計算。

#### Hit Frequency

```text
hitFrequency = hits / spinCount × 100
```

目前 `hits` 在 `spinWinnings > 0` 時增加。

#### Volatility Distribution

`Spin Result.spinResults.totalPayout` 會累積到 `Volatility Estimator`。Estimator 計算 mean、variance、standard deviation 與 amplitude，然後 `Distribution Chart` 使用 normal PDF 顯示曲線。圖表的 X 軸範圍約為 `mean ± 4 × standardDeviation`。

### 6. 專案資料格式

`project.json` 以 component 為單位保存圖形：

```text
project
 ├─ components[]
 │   ├─ name
 │   └─ graph
 │      ├─ roots[]
 │      ├─ visualRoots[]
 │      └─ connections[]
 └─ settings / metadata
```

每條 connection 以 `fromId`、`fromProperty`、`toId`、`toProperty` 描述來源節點、來源 port、目標節點與目標 port。這也是 Editor 與 Runtime 之間同步執行圖的主要資料。

### 7. `@xgenia/pro-nodes` 與目前開源執行環境

slotEngine 的 slot 節點原本預期由私有 `@xgenia/pro-nodes` 提供。如果該模組不存在，Runtime 會將未知節點替換成 fallback node，造成 Spin signal 沒有真正執行、Reel Strip 不更新。

目前開源專案已加入 local slot compatibility module：

- `packages/xgenia-runtime/src/nodes/slot-games.js`
- `packages/xgenia-viewer-react/src/local-pro-nodes.js`
- `packages/xgenia-viewer-react/src/dummy-pro-nodes.js`

這些節點提供 slotEngine 所需的主要 ports 與 calculations，使專案在沒有私有 Pro package 時仍可執行。若要使用完整商業版 Pixi / Pro 節點，仍應改用正式的 `@xgenia/pro-nodes` 套件。

### 8. 開發與建置

```bash
npm install
npm run dev      # 啟動 Editor，並監看 Runtime / Viewer 變更
npm start        # 建置並啟動 production-oriented Editor workflow
```

修改 Runtime 或 Viewer 後，需要完整重新啟動 XGENIA Editor，讓新的 renderer / viewer bundle 載入。

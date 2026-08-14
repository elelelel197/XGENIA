# Xgenia slot Engine template 技術概要

## 1. Template 定位

Xgenia slot Engine template 是建立在 XGENIA visual node graph 平台上的 slot game 範例。它將 Reel Strip 生成、Spin、得獎判定、彩金、Free Spins、統計與結果顯示拆成可重用的元件與節點。

## 2. 系統架構

```mermaid
flowchart LR
  Editor["XGENIA Editor"] --> Project["project.json"]
  Project --> Runtime["XGENIA Runtime"]
  Runtime --> Viewer["React Viewer"]
  Runtime --> Slot["slot Engine template"]
  Runtime --> Modules["External Node Modules"]
```

### 主要層級

- **XGENIA Editor**：編輯節點、元件、參數與連線，並提供 Preview。
- **project.json**：保存完整專案圖形資料，包括 components、nodes、parameters 與 connections。
- **XGENIA Runtime**：載入 graph model、建立節點 instance、處理 signal、資料傳遞與更新週期。
- **React Viewer**：渲染 Button、Text、Reel Visualizer、Distribution Chart 等視覺節點。
- **External Node Module**：提供額外或商業節點，例如 `@xgenia/pro-nodes`。

## 3. Template 元件

### Generate Reel Strips

負責建立初始 Reel Strip：

```text
Generate Symbol Weights
        ↓
Reel Strips Generator
        ↓
Init Free Spins
```

- `Generate Symbol Weights`：依 Weight Formula 產生 symbol 相對權重。
- `Reel Strips Generator`：依權重、column size 與 random seeds 產生各 reel strip。
- `Init Free Spins`：依設定調整 Free Spins symbol 與 blocked reels。

### Spin the Reels

```text
Weighted Reels
        ↓
Calculate Free Spins States
        ↓
Reels / Stop Position List
```

- `Weighted Reels`：從 Reel Strip 選擇 stop position，建立可視 reels matrix。
- `Calculate Free Spins States`：更新 capital、total bets、free spins 與 free-spin symbol count。

### Check Spin Winnings

一般 Payline 模式：

```text
Check Wins → Calculate Winnings
```

Reel Ways 模式：

```text
Reel Ways Check Wins → Reel Ways Calculate Winnings
```

### Spin Result / Spin Calculate

- `Spin Result`：封裝 reels、stop positions、winning lines、spin payout 與結果物件。
- `Spin Calculate`：更新 capital、total bets、total winnings、spin count 與 hits。
- `State Manager`：保存跨 Spin 的遊戲狀態。
- `Audit Trail Generator`：保存 Reel Strip、seed、stop positions 與測試資料。
- `Export Game Metrics`：輸出遊戲統計與結果。

## 4. Spin 資料流

```mermaid
flowchart TD
  A["Spin button / Do signal"] --> B["Spin the Reels"]
  B --> C["Weighted Reels"]
  C --> D["Reels + Stop Positions"]
  D --> E["Check Spin Winnings"]
  E --> F["Spin Winnings"]
  F --> G["Spin Result"]
  G --> H["Spin Calculate"]
  H --> I["State Manager"]
  G --> J["Volatility Estimator"]
  D --> K["Reel Visualizer"]
```

XGENIA 使用兩種主要連線：

- **Signal port**：觸發動作，例如 `Do`、`Done`、`Reset`。
- **Data port**：傳遞 numbers、arrays、objects，例如 reels、payout、paytable。

## 5. 主要數學規則

### Weight Formula

`x` 是 symbol index，從 1 開始。公式輸出相對權重，runtime 會自動 normalization，因此不需要總和等於 1。

```text
Math.exp(-x / 15)
```

權重越高，symbol 在 Reel Strip 中出現的機率越高。

### Payline Hit

一般中獎需要：

1. 從左側 reel 開始連續匹配。
2. 達到 `Min Consecutive Symbols`，預設通常是 3。
3. Wild symbol 可以替代其他 symbol。
4. 不接受全 Wild 或全 Free Spins symbol 的一般 payline win。

### Payout

有效 winning line 會依下列資料計算：

```text
bet amount
payline count
winning symbol
sequence length
paytable multiplier
```

### Hit Frequency

```text
hitFrequency = hits / spinCount × 100
```

目前 `hits` 在 `spinWinnings > 0` 時增加。

### Volatility Distribution

`Spin Result.spinResults.totalPayout` 會傳給 `Volatility Estimator`。Estimator 累積每次 payout，計算 mean、variance、standard deviation 與 amplitude。

`Distribution Chart` 再用 mean 與 standard deviation 產生 normal PDF 曲線，X 軸範圍約為 `mean - 4 × standardDeviation` 到 `mean + 4 × standardDeviation`。

## 6. project.json 資料模型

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

每條 connection 包含：

```text
fromId
fromProperty
toId
toProperty
```

這些欄位描述來源節點、來源 port、目標節點與目標 port，Editor 與 Runtime 依此重建執行圖。

## 7. Runtime 與 slot nodes

slot Engine template 原始設計預期使用私有 `@xgenia/pro-nodes`。若該模組不存在，未知 slot node 會被建立成 fallback node，導致 Spin signal 不會真正執行。

目前開源專案提供 local compatibility module：

```text
packages/xgenia-runtime/src/nodes/slot-games.js
packages/xgenia-viewer-react/src/local-pro-nodes.js
packages/xgenia-viewer-react/src/dummy-pro-nodes.js
```

這些節點提供 template 所需的主要 ports 與 calculation，使 Reel Strip 與 Spin 在沒有私有 Pro package 時仍能執行。若需要完整 Pixi / Pro 節點功能，應改用正式的 `@xgenia/pro-nodes`。

## 8. 開發與啟動

```bash
npm install
npm run dev
```

修改 Runtime 或 Viewer 後，應完整關閉並重新啟動 XGENIA Editor，確保新的 renderer / viewer bundle 已載入。

## 9. 重要檔案

```text
packages/xgenia-editor/       Editor 與 Electron 應用程式
packages/xgenia-runtime/      Runtime、NodeContext、GraphModel、節點
packages/xgenia-viewer-react/ React Viewer 與視覺節點
C:/Users/eric.lai/Desktop/slotEngine/project.json  slotEngine template 專案圖形
```

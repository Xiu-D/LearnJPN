# 小狐狸日文

用唱歌、手寫和歌留多學日文五十音的網頁 App，可以加到 iPhone 主畫面，離線也能用。

每一行假名有三個階段，每完成一個，小狐狸就多長一條尾巴，全部完成時尾巴尖會變成金色：

1. **認識**：唱這一行、看字源變成假名、選擇、聽音拍牌
2. **手寫**：描字、自己寫、憑記憶寫，逐筆判斷筆順和方向
3. **活用**：單字、拼字排列、看圖選擇、錄音跟讀

學過的假名會在 1、2、4、8、16、32 天後回來複習。

## 開發

```bash
npm install
npm run dev      # 開發伺服器
npm test         # 單元測試與素材檢查
npm run build    # 輸出到 dist/
npm run e2e      # 用手機尺寸的瀏覽器走完整個 App（先 build）
```

推到 `main` 會由 GitHub Actions 部署到 GitHub Pages（先在 Settings → Pages 把 Source 設成 GitHub Actions）。

## 裝到 iPhone

用 Safari 打開網址，按「分享」，選「加入主畫面」。進度存在主畫面的 App 裡，和 Safari 分頁不共用。

## 素材授權

- 筆順：KanjiVG © Ulrich Apel，CC BY-SA 3.0。`src/data/strokes.gen.json` 由它改作，採相同授權。
- 發音與歌聲：HTS Voice "Mei" © 名古屋工業大學 MMDAgent Project Team，CC BY 3.0。
- 字型：Huninn、Klee One，SIL Open Font License 1.1。
- 歌曲：〈五十音のうた〉為原創旋律；〈ちょうちょう〉〈さくらさくら〉為公版。

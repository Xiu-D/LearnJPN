# 小狐狸日文

用動畫歌、手寫、歌留多和語音辨識學日文假名的 iPhone App，五十音、濁音、拗音都有。除了歌曲的影片，離線都能用。同一份程式也能當網頁版，加到主畫面使用。

每一行假名是山路上的一座鳥居，有三個階段，每完成一個，小狐狸就點亮一盞燈。每亮滿五座鳥居，小狐狸多長一條尾巴，全部學完是九條：

1. **認識**：看字源變成假名（濁音看點點長出來，拗音看小字靠過來）、選擇、聽音拍牌
2. **手寫**：描字、自己寫、憑記憶寫，逐筆判斷筆順和方向
3. **活用**：單字、拼字排列、看圖選擇、跟著說、看圖說單字（iPhone App 會告訴你它聽成什麼）

平假名的清音學完後，濁音和片假名會一起開放，先學哪個都可以。學過的假名會在 1、2、4、8、16、32 天後回來複習。

## 歌曲

13 首動畫主題曲和很紅的日文歌，從慢歌排到快歌。每一首都能這樣學：

1. **歌名拆解**：一塊一塊看懂歌名，學會裡面的一個文法，再拼回來
2. **認字**：12 到 18 個歌裡真的有的字。學過的假名會亮起來，沒學過的可以先學
3. **聽歌抓字**：播官方影片，聽到哪個字就拍哪張牌。之後每個字都能跳回歌裡那一刻，反覆聽、放慢聽
4. **小考**：看懂、聽懂、拼得出來
5. **逐句練習**：貼上自己的歌詞，跟著標一遍，就能一句一句反覆聽、填空、排順序。iPhone App 會自動標上漢字的讀音

影片用 YouTube 自己的播放器播放，要連上網路。

這些歌和歌詞都有版權，所以這個專案不放錄音、影像、封面和歌詞，只放歌名、影片連結、單字和自己寫的說明。你貼上的歌詞只存在你的手機裡。

## 開發

```bash
npm install
npm run dev      # 開發伺服器
npm test         # 單元測試與素材檢查
npm run build    # 輸出到 dist/
npm run e2e      # 用手機尺寸的瀏覽器走完整個 App（先 build）
node tools/check_videos.mjs   # 問 YouTube：每首歌的影片還在嗎、能不能嵌入播放
```

推到 `main` 會由 GitHub Actions 部署到 GitHub Pages（先在 Settings → Pages 把 Source 設成 GitHub Actions）。

## 裝到 iPhone

### iPhone App（有語音辨識）

每次推送後，GitHub Actions 的「iPhone app」會產生沒有簽名的安裝檔 `LearnJPN.ipa`。用 [AltStore Classic](https://faq.altstore.io) 以自己的 Apple 帳號簽名安裝；免費帳號每 7 天要更新一次。

### 網頁版

用 Safari 打開網址，按「分享」，選「加入主畫面」。進度存在主畫面的 App 裡，和 Safari 分頁不共用。

## 素材授權

- 筆順：KanjiVG © Ulrich Apel，CC BY-SA 3.0。`src/data/strokes.gen.json` 由它改作，採相同授權。
- 發音：VOICEVOX:WhiteCUL、VOICEVOX:雀松朱司（對話中的另一個人）。`public/audio/kana`、`public/audio/words` 和 `public/audio/say` 由 [VOICEVOX](https://voicevox.hiroshiba.jp) 合成，拿去別處用時也要標示這個名稱，並遵守 [WhiteCUL 的規約](https://www.whitecul.com/guideline)和 [雀松朱司 的規約](https://www.virvoxproject.com/voicevoxの利用規約)。
- 音效：`tools/build_sfx.py` 自製。
- 字型：Huninn、Klee One，SIL Open Font License 1.1。
- 歌曲：錄音、影片和歌詞的權利屬於各自的權利人，這裡都沒有收錄。歌曲頁的圖案是自己畫的，不是原本的封面。

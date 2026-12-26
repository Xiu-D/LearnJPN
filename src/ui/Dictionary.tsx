import { useEffect, useMemo, useRef, useState } from 'react'
import { stopAll, unlock } from '../lib/audio'
import { buildPractice, kanjiOf, loadDictionary, lookInside, lookUp, meaningOf, settled, starred, type Dictionary as Book, type Entry } from '../lib/study/dictionary'
import type { StudyEx } from '../lib/study/exam'
import { choicesOf, swapped } from '../lib/study/life'
import { plain } from '../lib/study/ruby'
import { getState, useStore } from '../lib/store'
import { Icon, Sheet, StarButton, useSettling } from './bits'
import { GrammarFacts, KanjiFacts, Line, POS } from './exam/exercises'
import { Jp, SayLine, Zh } from './exam/Jp'
import { Ending, FIELD, StudySession, paint } from './exam/StudySession'
import { Fox } from './Fox'
import { useScenes } from './life/bits'
import '../exam.css'
import '../find.css'

const MOST = 60
const KIND = { word: '單字', kanji: '漢字', grammar: '文法', phrase: '常用句' } as const
const about = (e: Entry) => (e.level ? `${e.level.toUpperCase()} ${KIND[e.kind]}` : KIND[e.kind])
/** One for each way of asking. */
const TRY = ['謝謝', '駅', 'たべる', 'gakkou']

/** Looks up what the app teaches, by Chinese, kanji, kana or Latin letters, and keeps what is starred. */
export function Dictionary({ onClose, onRound }: { onClose: () => void; onRound: (under: boolean) => void }) {
  const { got: book, failed, again } = useScenes(loadDictionary)
  const { stars } = useStore()
  const [typed, setTyped] = useState('')
  /** What is open, and what it was opened from. */
  const [open, setOpen] = useState<Entry[]>([])
  const [round, setRound] = useState<{ list: StudyEx[]; n: number } | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const asked = settled(typed)
  const found = useMemo(() => (book ? lookUp(book, asked) : []), [book, asked])
  const inside = useMemo(() => (book && asked && !found.length ? lookInside(book, asked) : []), [book, asked, found])
  const kept = book ? starred(book, stars) : []
  // What loses its star stays until the page is left: the next one would slide under the finger.
  const rows = useRef<Entry[]>([])
  rows.current = asked || round ? [] : [...kept.filter((e) => !rows.current.includes(e)), ...rows.current]
  const settling = useSettling(round === null)
  // Suggestions make way for what they find.
  const changing = useSettling(asked ? 'found' : 'kept')
  useEffect(() => void body.current?.scrollTo(0, 0), [asked])
  useEffect(() => (onRound(round !== null), () => onRound(false)), [round === null]) // eslint-disable-line react-hooks/exhaustive-deps

  const practise = () => {
    unlock()
    stopAll()
    const list = buildPractice(book!, getState().stars, getState().study.cards)
    if (list.length) setRound({ list, n: (round?.n ?? 0) + 1 })
  }
  if (round)
    return (
      <StudySession
        key={round.n}
        title="收藏練習"
        list={round.list}
        onClose={() => setRound(null)}
        ending={(r) => <Ending title="收藏練習完成" note={round.list.some((x) => 'card' in x && x.card) ? '練過的也會排進每天的複習。' : undefined} result={r} field={FIELD} on={{ name: '再練一輪', go: practise }} onClose={() => setRound(null)} />}
      />
    )
  const shown = open.at(-1)
  const list = (entries: Entry[]) => (
    <ul className="find-rows">
      {entries.slice(0, MOST).map((e) => (
        <li key={e.keys[0]}>
          <button onClick={() => (field.current?.blur(), setOpen([e]))}>
            <span className="pic" aria-hidden="true">
              {e.pic}
            </span>
            <span className="find-what">
              <Jp text={e.jp} ruby />
              <span>{meaningOf(e)}</span>
            </span>
            <small>{about(e)}</small>
          </button>
          <StarButton keys={e.keys} name={plain(e.jp)} />
        </li>
      ))}
    </ul>
  )
  return (
    <main className={`find ${settling}`}>
      <form role="search" onSubmit={(e) => (e.preventDefault(), field.current?.blur())}>
        <button type="button" className="round round-clear" aria-label="返回" onClick={onClose}>
          <Icon name="back" />
        </button>
        <label>
          <Icon name="find" />
          <input ref={field} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label="查單字" placeholder="中文、漢字、假名" value={typed} onChange={(e) => setTyped(e.target.value)} />
          {typed && (
            <button type="button" aria-label="清除" onClick={() => (setTyped(''), field.current?.focus())}>
              <Icon name="close" />
            </button>
          )}
        </label>
      </form>
      {/* The keyboard goes as soon as the list is moved. */}
      <div className={`find-body ${changing}`} ref={body} onTouchMove={() => field.current?.blur()}>
        {!book ? (
          <div className="find-none" role="status">
            {failed ? (
              <>
                <h2>字典沒有載入</h2>
                <p>連上網路後再試一次。</p>
                <button className="second" onClick={again}>
                  重新載入
                </button>
              </>
            ) : (
              <p>翻開字典中…</p>
            )}
          </div>
        ) : asked ? (
          <>
            {found.length > 0 ? (
              list(found)
            ) : /^[a-z]{1,2}$/.test(asked) ? null : inside.length ? (
              <>
                <h2 className="find-inside">沒有完全一樣的，先看看裡面的字</h2>
                {list(inside)}
              </>
            ) : (
              <div className="find-none">
                <span>
                  <Fox mood="still" />
                </span>
                <h2>找不到「{typed.trim()}」</h2>
                <p>這裡查得到的是 App 教的字。換個說法，或改用中文、漢字、假名、羅馬拼音再試一次。</p>
              </div>
            )}
            <p className="legend" role="status">
              {found.length > MOST ? `先列出最接近的 ${MOST} 個，多打一個字會更準。` : found.length ? `找到 ${found.length} 個` : ''}
            </p>
          </>
        ) : rows.current.length ? (
          <>
            <div className="find-kept">
              <h2>
                收藏<small className="soft">{kept.length} 個</small>
              </h2>
              <button className="main" disabled={!kept.length} onClick={practise}>
                練習收藏
              </button>
            </div>
            {list(rows.current)}
            {rows.current.length > MOST && <p className="legend">先列出最新的 {MOST} 個，其他的用查詢找得到。</p>}
          </>
        ) : (
          <div className="find-none">
            <span>
              <Fox mood="still" />
            </span>
            <h2>想查什麼？</h2>
            <p>用中文、漢字、假名或羅馬拼音都找得到。看到想記住的，按星星收藏，就能只練這些。</p>
            <ul aria-label="試試看">
              {TRY.map((t) => (
                <li key={t}>
                  <button onClick={() => setTyped(t)}>{t}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {shown && book && (
        <Sheet title={about(shown)} onClose={() => setOpen([])}>
          <Details key={shown.keys[0]} e={shown} book={book} from={open.at(-2)} onBack={() => setOpen(open.slice(0, -1))} onOpen={(e) => setOpen([...open, e])} />
        </Sheet>
      )}
    </main>
  )
}

/** All the app knows about one thing. */
function Details({ e, book, from, onBack, onOpen }: { e: Entry; book: Book; from?: Entry; onBack: () => void; onOpen: (e: Entry) => void }) {
  const { word, kanji, point, phrase } = e
  const parts = kanjiOf(book, e)
  const settling = useSettling(null)
  return (
    <div className={`find-page study ${settling}`} style={paint(FIELD)}>
      {from && (
        <button className="quiet find-from" onClick={onBack}>
          回到「{plain(from.jp)}」
        </button>
      )}
      {kanji && <KanjiFacts kanji={kanji} />}
      {point && <GrammarFacts point={point} />}
      {(word || phrase) && (
        <>
          <div className="find-head">
            <h3 className={phrase ? 'ex-sentence' : 'ex-pattern'}>
              {e.pic && <span className="pic">{e.pic}</span>}
              <Jp text={e.jp} ruby />
            </h3>
            <StarButton keys={e.keys} name={plain(e.jp)} />
            <SayLine text={e.jp} />
          </div>
          <p>
            <b className="mean">{meaningOf(e)}</b>
            {word?.pos && POS[word.pos] && <small className="soft ex-pos">{POS[word.pos]}</small>}
          </p>
          {e.also.jp.length > 0 && (
            <p>
              也寫成{' '}
              {e.also.jp.map((jp, i) => (
                <span key={jp}>
                  {i > 0 && '、'}
                  <Jp text={jp} ruby />
                </span>
              ))}
            </p>
          )}
          {word?.note && (
            <p className="ex-note">
              <Zh text={word.note} />
            </p>
          )}
          {word?.ex && <Line jp={word.ex[0]} zh={word.ex[1]} />}
        </>
      )}
      {phrase && (
        <>
          <p className="ex-note">用在：{phrase.when}</p>
          {choicesOf(phrase)
            .map((c) => swapped(phrase, c))
            .filter((p) => plain(p.jp) !== plain(e.jp))
            .map((p) => (
              <Line key={p.jp} jp={p.jp} zh={p.zh.replace(/[[\]]/g, '')} />
            ))}
        </>
      )}
      {parts.length > 0 && (
        <section>
          <h3>裡面的漢字</h3>
          <ul className="find-kanji">
            {parts.map((k) => (
              <li key={k.jp}>
                <button onClick={() => onOpen(k)}>
                  <span className="kana" lang="ja">
                    {k.jp}
                  </span>
                  <small>{k.zh}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="legend">學得到的地方：{e.places.join('、')}</p>
    </div>
  )
}

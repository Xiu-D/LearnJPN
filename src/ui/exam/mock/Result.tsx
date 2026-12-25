import { useEffect, useMemo, useState } from 'react'
import { sayLine, stopAll } from '../../../lib/audio'
import { FULL, LEAST, NAMES, PASS, SKILLS, itemsOf, percent, scoreOf, scriptOf, sectionOf, toPractise, type Item, type Taken } from '../../../lib/study/mock'
import type { Mock, Question } from '../../../lib/study/types'
import { Icon, Sheet, useSettling } from '../../bits'
import { Fox } from '../../Fox'
import { Bubbles, Jp, Zh } from './Jp'

export function Result({ mock, taken, fresh, onClose, onAgain }: { mock: Mock; taken: Taken; fresh: boolean; onClose: () => void; onAgain: () => void }) {
  const { answers } = taken
  const items = useMemo(() => taken.todo.flatMap((id) => itemsOf(sectionOf(mock, id))), [mock, taken])
  const score = scoreOf(mock, taken.todo, answers)
  const weak = toPractise(score)
  const wrong = items.filter((x) => answers[x.key] !== x.q.answer)
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<Item | null>(null)
  const settling = useSettling(null)
  const shown = all ? items : wrong
  const short = score.total === null ? 0 : PASS[mock.level] - score.total
  const names = taken.todo.map((id) => NAMES[id]).join('、')
  const parts = [...new Set(shown.map((x) => x.part))]
  return (
    <main className={`mk ${settling}`}>
      <header className="mk-top">
        <button className="round round-clear" aria-label="關閉" onClick={onClose}>
          <Icon name="close" />
        </button>
        <p>
          {mock.level.toUpperCase()} 模擬考
          <small>{score.total === null ? names : '成績單'}</small>
        </p>
      </header>
      <div className="mk-scroll">
        <div className={`mk-verdict ${fresh ? 'fresh' : ''}`}>
          <span className="mk-fox" aria-hidden="true">
            <Fox mood={(score.passed ?? percent(score.sum) >= 60) ? 'happy' : 'still'} />
          </span>
          <h1>
            {score.passed === null
              ? `${score.sum.all} 題答對 ${score.sum.right} 題`
              : score.passed
                ? '到合格標準了'
                : short > 0
                  ? `離合格還差 ${short} 分`
                  : `總分夠了，${score.language! < LEAST.language ? '語言知識和讀解' : '聽解'}還不到門檻`}
          </h1>
          {score.passed && (
            <span className="mk-seal kana" aria-hidden="true">
              合格
            </span>
          )}
        </div>
        {(score.total !== null || score.listening !== null || score.language !== null) && (
          <>
            <table className="mk-slip">
              <thead>
                <tr>
                  <th scope="col">項目</th>
                  <th scope="col">估計得分</th>
                  <th scope="col">合格門檻</th>
                </tr>
              </thead>
              <tbody>
                {score.language !== null && <Scale name="語言知識（文字、語彙、文法）和讀解" points={score.language} full={FULL.language} least={LEAST.language} />}
                {score.listening !== null && <Scale name="聽解" points={score.listening} full={FULL.listening} least={LEAST.listening} />}
                {score.total !== null && <Scale name="總分" points={score.total} full={180} least={PASS[mock.level]} total />}
              </tbody>
            </table>
            <p className="note">這是照答對比例估的分數。正式考試會依題目難度換算，結果會不一樣。{score.total !== null && '三項都到門檻才算合格。'}</p>
          </>
        )}
        {score.passed === null && score.listening === null && <p className="note">要估計分數，請考整份考卷。</p>}

        <h2>各部分答對多少</h2>
        <ul className="mk-shares">
          {score.skills.map((s) => (
            <li key={s.skill}>
              <span>{SKILLS[s.skill][0]}</span>
              <span>
                {s.right} / {s.all}
              </span>
              <i aria-hidden="true">
                <i style={{ width: `${percent(s)}%` }} />
              </i>
            </li>
          ))}
        </ul>

        <h2>接下來練什麼</h2>
        {weak.length ? (
          <ul className="mk-todo">
            {weak.map((s) => (
              <li key={s.skill}>
                <b>{SKILLS[s.skill][0]}</b>
                <p>{SKILLS[s.skill][1]}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>每個部分都答對八成以上。把答錯的看過一遍，再考下一回。</p>
        )}

        <div className="mk-look">
          <h2>檢討考卷</h2>
          <div className="switch" role="group" aria-label="要看哪些題目">
            <button aria-pressed={!all} onClick={() => setAll(false)}>
              答錯的
            </button>
            <button aria-pressed={all} onClick={() => setAll(true)}>
              全部
            </button>
          </div>
        </div>
        {shown.length ? (
          <>
            <p className="note">實心的是你的答案，紅圈是正確答案。點一題看說明。</p>
            {parts.map((part) => {
              const mine = shown.filter((x) => x.part === part)
              return (
                <section key={mine[0]!.key}>
                  <h3>{SKILLS[mine[0]!.skill][0]}</h3>
                  <ul className="mk-card mk-marked">
                    {mine.map((x) => {
                      const chosen = answers[x.key]
                      return (
                        <li key={x.key}>
                          <button aria-label={`第 ${x.no} 題，${chosen === x.q.answer ? '答對' : `答錯，正確答案是 ${x.q.answer + 1}`}`} onClick={() => setOpen(x)}>
                            <b>{x.no}</b>
                            <Bubbles n={x.q.options.length} chosen={chosen} right={x.q.answer} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </>
        ) : (
          <p>全部答對，沒有要檢討的題目。</p>
        )}
      </div>
      <footer className="mk-foot mk-turn">
        <button className="second" onClick={onAgain}>
          再考一次
        </button>
        <button className="main" onClick={onClose}>
          完成
        </button>
      </footer>
      {open && <Review list={shown.includes(open) ? shown : items} item={open} chosen={answers[open.key]} onItem={setOpen} />}
    </main>
  )
}

function Scale({ name, points, full, least, total }: { name: string; points: number; full: number; least: number; total?: boolean }) {
  return (
    <tr className={total ? 'mk-total' : ''}>
      <th scope="row">{name}</th>
      <td>
        <b>{points}</b> / {full}
      </td>
      <td className={points >= least ? 'mk-met' : 'mk-unmet'}>
        {least}
        <small>{points >= least ? '達到' : '未達'}</small>
      </td>
    </tr>
  )
}

function Review({ list, item, chosen, onItem }: { list: Item[]; item: Item; chosen?: number; onItem: (item: Item | null) => void }) {
  const at = list.indexOf(item)
  const { q, read, listen, star } = item
  const [text, setText] = useState(false)
  useEffect(() => stopAll, [item])
  const turn = (to: number) => {
    onItem(list[to]!)
    document.querySelector('.sheet')?.scrollTo(0, 0)
  }
  return (
    <Sheet title={`${SKILLS[item.skill][0]} ${item.no}`} onClose={() => onItem(null)}>
      <div className="mk-review" key={item.key}>
        {listen && (
          <>
            <p className="note"><Zh text={listen.scene} /></p>
            <Script item={item} />
          </>
        )}
        {read &&
          (text ? (
            <div className="mk-pairs">
              <h3><Zh text={read.title} /></h3>
              {read.text.map(([jp, zh], i) => (
                <p key={i}>
                  <Jp text={jp} />
                  <small><Zh text={zh} /></small>
                </p>
              ))}
            </div>
          ) : (
            <button className="second" onClick={() => setText(true)}>
              看文章和翻譯
            </button>
          ))}
        {!listen && (
          <p className="mk-ask-line">
            {star ? (
              <Jp
                text={q.q}
                slot={(_, isStar) => (
                  <span className={`mk-slot ${isStar ? 'mk-full' : ''}`}>
                    {isStar && (
                      <>
                        <Jp text={q.options[q.answer]!} />
                        <sup aria-hidden="true">★</sup>
                      </>
                    )}
                  </span>
                )}
              />
            ) : (
              <Jp text={q.q} />
            )}
            {(q as Question).zh && <small><Zh text={(q as Question).zh!} /></small>}
          </p>
        )}
        <ul className="mk-options">
          {q.options.map((o, i) => (
            <li key={i} className={i === q.answer ? 'key' : ''}>
              <i className={chosen === i ? 'filled' : ''} aria-hidden="true">
                {i + 1}
              </i>
              <Jp text={o} />
              <small className={chosen === i && i === q.answer ? 'mk-ok' : ''}>{i === q.answer ? (chosen === i ? '你答對了' : star ? '★ 的答案' : '正確答案') : chosen === i ? '你選的' : ''}</small>
            </li>
          ))}
        </ul>
        <p className="mk-why">
          {chosen === undefined && '這題沒有作答。'}
          <Zh text={q.why} />
        </p>
      </div>
      <div className="mk-turn">
        <button className="second" disabled={at === 0} onClick={() => turn(at - 1)}>
          上一題
        </button>
        <button className="second" disabled={at + 1 >= list.length} onClick={() => turn(at + 1)}>
          下一題
        </button>
      </div>
    </Sheet>
  )
}

function Script({ item }: { item: Item }) {
  const l = item.listen!
  const [playing, setPlaying] = useState(-1)
  const script = useMemo(() => scriptOf(l), [l])
  const all = async () => {
    // Another tap, or leaving, stops this: it then finds a newer turn.
    const mine = ++turns
    for (const [i, s] of script.entries()) {
      if (mine !== turns) return
      setPlaying(i)
      await Promise.race([sayLine(s.jp, s.voice), new Promise((done) => setTimeout(done, 4000 + s.jp.length * 350))])
      await new Promise((done) => setTimeout(done, 300))
    }
    if (mine === turns) setPlaying(-1)
  }
  useEffect(
    () => () => {
      turns++
    },
    [],
  )
  const stop = () => {
    turns++
    stopAll()
    setPlaying(-1)
  }
  return (
    <div className="mk-pairs">
      <button className="second" onClick={() => (playing < 0 ? void all() : stop())}>
        <Icon name={playing < 0 ? 'play' : 'pause'} />
        {playing < 0 ? '整段播放' : '停止'}
      </button>
      {l.lines.map((x, i) => (
        <p key={i} className="mk-line">
          <button className="round" aria-label="播放這一句" onClick={() => (stop(), void sayLine(x.jp, x.who === 'b' ? 'b' : 'a'))}>
            <Icon name="sound" />
          </button>
          <span>
            <Jp text={x.jp} />
            <small><Zh text={x.zh} /></small>
          </span>
        </p>
      ))}
      {l.q && (
        <p className="mk-ask-line">
          <Jp text={l.q} />
        </p>
      )}
    </div>
  )
}
let turns = 0

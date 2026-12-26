import { useState } from 'react'
import { cue, unlock } from '../../lib/audio'
import { loadNumbers, loadScenes } from '../../lib/study/content'
import { PARTS, inkOn, lifeProgress, nextScene, partId, phraseSteps, replySteps, signSteps, wordSteps, type LifeStep, type Part } from '../../lib/study/life'
import { lifeDue, lifeReview } from '../../lib/study/review'
import { finishStep, useStudy } from '../../lib/study/store'
import type { Scene } from '../../lib/study/types'
import { FindButton, Icon, useSettling } from '../bits'
import { Fox } from '../Fox'
import { Lantern } from '../shrine'
import { Jp, Waiting, Zh, lookOf, useScenes } from './bits'
import { NumbersGame } from './Numbers'
import { Phrases } from './Phrases'
import { Rounds } from './Rounds'
import { Shop } from './Shop'
import { Street } from './Street'
import { Talk } from './Talk'
import '../../life.css'

const scenesOnce = () => loadScenes('all')

/** The tab 生活: the shopping street at the foot of the mountain. */
export function Life({ onOpen }: { onOpen: (id: string) => void }) {
  const study = useStudy()
  const { got: scenes, failed, again } = useScenes(scenesOnce)
  const open = (id: string) => (unlock(), onOpen(id))
  const next = scenes && nextScene(study, scenes)
  if (!scenes || !next)
    return (
      <div className="screen lf">
        <Waiting failed={failed} again={again} />
      </div>
    )
  const { lit, count } = lifeProgress(study, next)
  return (
    <div className="learn lf">
      <header className="learn-top">
        <FindButton />
      </header>
      <Street scenes={scenes} study={study} next={next} onOpen={open} />
      <section className="dock">
        <div className="dock-in lf-dock">
          <div>
            <h1>{next.title}</h1>
            <p className="soft"><Zh text={next.goal} /></p>
          </div>
          <span className="lf-lamps" role="img" aria-label={`亮了 ${count} 盞燈，共五盞`}>
            {lit.map((on, i) => (
              <Lantern key={i} lit={on} />
            ))}
          </span>
          <div className="lf-go">
            <button className="main" onClick={() => open(next.id)}>
              {count && count < PARTS.length ? '回店裡繼續' : '走進店裡'}
            </button>
            <button className="second" onClick={() => open('numbers')}>
              聽數字
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

export function LifePage({ id, onClose }: { id: string; onClose: () => void }) {
  const numbers = useScenes(() => (id === 'numbers' ? loadNumbers('all') : Promise.resolve(null)))
  const scenes = useScenes(scenesOnce)
  const load = id === 'numbers' ? numbers : scenes
  const scene = scenes.got?.find((s) => s.id === id)
  if (id === 'numbers' && numbers.got) return <NumbersGame sets={numbers.got.sets} onClose={onClose} />
  if (id !== 'numbers' && scene) return <ScenePage scene={scene} onClose={onClose} />
  return (
    <main className="screen lf">
      <button className="round round-clear lf-back" aria-label="回到街上" onClick={onClose}>
        <Icon name="back" />
      </button>
      <Waiting failed={load.failed} again={load.again} />
    </main>
  )
}

/** What waits behind each lamp. */
const noteOf = (scene: Scene, part: Part) =>
  ({
    words: `${scene.words.length} 個店裡用得到的字`,
    phrases: `${scene.phrases.length} 句，換幾個字就能用在別的地方`,
    talk: `${scene.talks.length} 段對話，聽完換你演`,
    replies: '聽店裡的人說話，選一句回他',
    signs: `${scene.signs.length} 塊牌子，還有 ${scene.tips.length} 個小提醒`,
  })[part]

function ScenePage({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const study = useStudy()
  const [part, setPart] = useState<Part | null>(null)
  const [steps, setSteps] = useState<LifeStep[]>([])
  const [done, setDone] = useState<{ part: Part; percent: number; fresh: boolean } | null>(null)
  const settling = useSettling(part)
  const open = (p: Part) => {
    unlock()
    setDone(null)
    if (p === 'words') setSteps(wordSteps(scene, Math.random))
    if (p === 'phrases') setSteps(phraseSteps(scene, Math.random))
    if (p === 'replies') setSteps(replySteps(scene, Math.random))
    if (p === 'signs') setSteps(signSteps(scene, Math.random))
    setPart(p)
  }
  const home = () => (setPart(null), setDone(null))
  const finish = (percent: number) => {
    if (!part) return
    const fresh = !(partId(scene, part) in study.done)
    cue('done')
    finishStep(partId(scene, part), percent)
    setDone({ part, percent: Math.round(percent), fresh })
  }
  if (done) return <Closing scene={scene} {...done} onHome={home} onOpen={open} />
  if (part === 'phrases') return <Phrases scene={scene} steps={steps} onClose={home} onDone={finish} />
  if (part === 'talk') return <Talk scene={scene} onClose={home} onDone={finish} />
  if (part) return <Rounds key={part} title={PARTS.find(([p]) => p === part)![1]} color={scene.color} steps={steps} onClose={home} onDone={finish} />
  const { lit, next } = lifeProgress(study, scene)
  return (
    <main className={`screen lf lf-home ${settling}`} style={lookOf(scene.color)}>
      <header className="lf-front">
        <button className="round lf-back" aria-label="回到街上" onClick={onClose}>
          <Icon name="back" />
        </button>
        <div className="lf-board">
          <Jp text={scene.sign} />
        </div>
        <div className="lf-cloths">
          <span className="pic" aria-hidden="true">
            {scene.pic}
          </span>
          <h1>{scene.title}</h1>
          <p><Zh text={scene.goal} /></p>
        </div>
      </header>
      <ol className="lf-steps">
        {PARTS.map(([p, name], i) => (
          <li key={p}>
            <button data-part={p} onClick={() => open(p)}>
              <Lantern lit={lit[i]!} />
              <span>
                <strong>{name}</strong>
                <small>{noteOf(scene, p)}</small>
              </span>
              <Icon name="next" />
            </button>
          </li>
        ))}
      </ol>
      <footer>
        <button className="main" onClick={() => open(next ?? 'talk')}>
          {next ? `開始${PARTS.find(([p]) => p === next)![1]}` : '再演一次對話'}
        </button>
      </footer>
    </main>
  )
}

const NTH = ['一', '二', '三', '四', '五']

/** Evening in front of the shop, with one more lamp under the eave. */
function Closing({ scene, part, percent, fresh, onHome, onOpen }: { scene: Scene; part: Part; percent: number; fresh: boolean; onHome: () => void; onOpen: (p: Part) => void }) {
  const { lit, count, next } = lifeProgress(useStudy(), scene)
  const settling = useSettling(null)
  const name = (p: Part) => PARTS.find(([x]) => x === p)![1]
  return (
    <main className="session finish dusk lf lf-closing" style={lookOf(scene.color)}>
      <div className="stage">
        <div className="lf-evening">
          <Shop scene={scene} lit={lit} lighting={fresh ? PARTS.findIndex(([p]) => p === part) : undefined} />
          <span>
            <Fox color={scene.color} on={inkOn(scene.color)} mood="happy" />
          </span>
        </div>
        <h1>{fresh ? (count === PARTS.length ? '五盞燈都亮了' : `第${NTH[count - 1]}盞燈亮了`) : `${name(part)}完成`}</h1>
        {part !== 'talk' && <p>{percent === 100 ? '全部一次答對。' : `一次就答對 ${percent}%。`}</p>}
        {count === PARTS.length && fresh && <p>「{scene.title}」這間店你可以自己去了。</p>}
      </div>
      <div className={`panel ${settling}`}>
        {part === 'signs' && (
          <ul className="lf-tips">
            {scene.tips.map((t) => (
              <li key={t}>
                <Zh text={t} />
              </li>
            ))}
          </ul>
        )}
        {next && (
          <button className="main" onClick={() => onOpen(next)}>
            接著學{name(next)}
          </button>
        )}
        <button className={next ? 'second' : 'main'} onClick={onHome}>
          回到店門口
        </button>
      </div>
    </main>
  )
}

/** Due words of everyday life, round after round. */
export const LifeReview = ({ list: first, onClose }: { list: LifeStep[]; onClose: () => void }) => {
  const [list, setList] = useState(first)
  const [percent, setPercent] = useState<number | null>(null)
  const left = lifeDue(useStudy())
  const settling = useSettling(percent)
  const more = async () => {
    const next = await lifeReview()
    if (next.length) setList(next), setPercent(null)
    else onClose()
  }
  if (percent === null)
    return <Rounds title="生活單字複習" color="#a8431f" steps={list} onClose={onClose} onDone={(p) => (cue('done'), setPercent(Math.round(p)))} />
  return (
    <main className="session finish dusk lf lf-closing">
      <div className="stage">
        <span className="lf-alone">
          <Fox mood="happy" />
        </span>
        <h1>{left ? '這一輪複習完了' : '複習完成'}</h1>
        <p>
          {percent === 100 ? '全部一次答對。' : `一次就答對 ${percent}%。`}
          {left > 0 && `今天還有 ${left} 題。`}
        </p>
      </div>
      <div className={`panel ${settling}`}>
        {left > 0 && (
          <button className="main" onClick={() => void more()}>
            繼續複習
          </button>
        )}
        <button className={left ? 'second' : 'main'} onClick={onClose}>
          {left ? '先到這裡' : '完成'}
        </button>
      </div>
    </main>
  )
}

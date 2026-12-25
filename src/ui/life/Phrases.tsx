import { useEffect, useMemo, useState } from 'react'
import { sayLine } from '../../lib/audio'
import { choicesOf, swapped, type LifeStep } from '../../lib/study/life'
import { plain } from '../../lib/study/ruby'
import { Icon, useSettling } from '../bits'
import { Jp, LineButton, Room, RubySwitch, Zh, type SceneProps } from './bits'
import { Rounds } from './Rounds'

/** One phrase at a time, with a slot that takes other words, then a short check. */
export function Phrases({ scene, steps, onClose, onDone }: SceneProps & { steps: LifeStep[] }) {
  const [at, setAt] = useState(0)
  const [slot, setSlot] = useState(0)
  const phrase = scene.phrases[at]
  const choices = useMemo(() => (phrase ? choicesOf(phrase) : []), [phrase])
  const now = phrase && choices.length ? swapped(phrase, choices[slot]!) : phrase
  useEffect(() => {
    if (now) void sayLine(now.jp)
  }, [at, slot]) // eslint-disable-line react-hooks/exhaustive-deps
  const settling = useSettling(at)
  if (!now) return <Rounds title="常用句" color={scene.color} steps={steps} onClose={onClose} onDone={onDone} />
  const go = (to: number) => (setAt(to), setSlot(0))
  const last = at === scene.phrases.length - 1
  return (
    <Room title="常用句" color={scene.color} close="close" onClose={onClose} progress={{ at, of: scene.phrases.length }} right={<RubySwitch />}>
      <div className="lf-scroll lf-phrase" key={at}>
        <p className="lf-when">
          <Zh text={now.when} />
        </p>
        <div className="lf-line" aria-live="polite">
          <Jp text={now.jp} />
          <p>
            <Zh text={now.zh} />
          </p>
        </div>
        <LineButton text={now.jp} big />
      </div>
      <div className={`panel ledge ${settling}`}>
        {choices.length > 0 && (
          <>
            <p className="note">換一個字說說看</p>
            <div className="lf-swaps">
              {choices.map(([jp, zh], i) => (
                <button key={plain(jp)} aria-pressed={i === slot} onClick={() => (i === slot ? void sayLine(now.jp) : setSlot(i))}>
                  <Jp text={jp} />
                  <small>
                    <Zh text={zh} />
                  </small>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="row lf-pager">
          <button className="second" disabled={!at} aria-label="上一句" onClick={() => go(at - 1)}>
            <Icon name="back" />
          </button>
          <button className="main" onClick={() => go(at + 1)}>
            {last ? '做個小測驗' : '下一句'}
          </button>
        </div>
      </div>
    </Room>
  )
}

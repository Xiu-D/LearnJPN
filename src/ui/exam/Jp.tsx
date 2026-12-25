import { Fragment } from 'react'
import { sayLine } from '../../lib/audio'
import { phrases, type Phrase } from '../../lib/study/phrases'
import { pieces, plain, type Voice } from '../../lib/study/ruby'
import { useStudy } from '../../lib/study/store'
import { Icon } from '../bits'

const Bit = ({ text, read, open }: Omit<Phrase, 'mark'>) => (
  <>
    {open && <wbr />}
    {read ? (
      <ruby>
        {text}
        <rt>{read}</rt>
      </ruby>
    ) : (
      text.split('＿').map((s, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="ex-gap" role="img" aria-label="空格" />}
          {s}
        </Fragment>
      ))
    )}
  </>
)

/** Japanese from content/exam and content/life. `hide` leaves out the readings of the marked part, `spell` writes it in kana. */
export function Jp({ text, ruby, mark = true, hide, spell }: { text: string; ruby?: boolean; mark?: boolean; hide?: boolean; spell?: boolean }) {
  const on = useStudy().ruby
  const show = ruby ?? on
  const all = phrases(pieces(text))
  const from = all.findIndex((p) => p.mark)
  const bare = ({ text, read, mark, open }: Phrase) => (mark && spell ? { text: read ?? text, open } : { text, open, read: show && !(mark && hide) ? read : undefined })
  const bits = (list: Phrase[]) => list.map((p, i) => <Bit key={i} {...bare(p)} />)
  if (!mark || from < 0)
    return (
      <span className="kana jp" lang="ja">
        {bits(all)}
      </span>
    )
  const to = all.findLastIndex((p) => p.mark) + 1
  return (
    <span className="kana jp" lang="ja">
      {bits(all.slice(0, from))}
      <mark className={plain(text.slice(text.indexOf('['), text.indexOf(']'))).length < 10 ? 'whole' : undefined}>{bits(all.slice(from, to))}</mark>
      {bits(all.slice(to))}
    </span>
  )
}

/** Chinese that may quote Japanese with its readings: 「{私|わたし}」. */
export function Zh({ text }: { text: string }) {
  const show = useStudy().ruby
  return (
    <span className="zh">
      {text.split(/(\{[^{}|]+\|[^{}|]+\})/).map((s, i) => {
        const [, word, read] = /^\{([^|]+)\|([^}]+)\}$/.exec(s) ?? []
        return word ? (
          <span key={i} lang="ja">
            <Bit text={word} read={show ? read : undefined} />
          </span>
        ) : (
          s
        )
      })}
    </span>
  )
}

export const SayLine = ({ text, voice, big }: { text: string; voice?: Voice; big?: boolean }) => (
  <button className={`round ${big ? 'round-big' : ''}`} aria-label={big ? '再聽一次' : `播放「${plain(text)}」`} onClick={() => void sayLine(text, voice)}>
    <Icon name="sound" />
  </button>
)

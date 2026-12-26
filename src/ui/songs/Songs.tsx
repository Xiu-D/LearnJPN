import { useMemo, useState } from 'react'
import { unlock } from '../../lib/audio'
import { LEVELS, TRACKS, isKnown, kanaOfSong, trackOf, type Track } from '../../lib/songs'
import { parseLyrics } from '../../lib/songs-lyrics'
import { useNotes, type SongNotes } from '../../lib/songs-store'
import { NO_SONG, useStore, type State } from '../../lib/store'
import { FindButton, Icon, useSettling } from '../bits'
import type { Plan } from '../Session'
import { Lantern, View as Hills } from '../shrine'
import { Catch } from './Catch'
import { Lyrics } from './Lyrics'
import { youTube } from './Player'
import { Quiz } from './Quiz'
import { Motif, Obi, Sleeve, lookOf } from './Sleeve'
import { Title } from './Title'
import { Words } from './Words'
import '../../songs.css'

const progress = (s: State, t: Track) => s.songs[t.id] ?? NO_SONG
const begun = (s: State, t: Track) => t.id in s.songs
/** The song to go on with: the last one begun that still has words to catch, else the first one untouched. */
const nextSong = (s: State) => TRACKS.findLast((t) => begun(s, t) && progress(s, t).best < t.words.length) ?? TRACKS.find((t) => !begun(s, t)) ?? TRACKS[0]!

/** The five steps of a song, in order. Each lights a lantern once it has been done. */
function litSteps(s: State, t: Track, notes: SongNotes) {
  const { title, best, quiz } = progress(s, t)
  const lines = notes.text ? parseLyrics(notes.text).length : 0
  return [title, kanaOfSong(t).every((c) => isKnown(s.cards, c)), best > 0, quiz > 0, lines > 0 && notes.marks.length >= lines]
}

export function Songs({ onOpen }: { onOpen: (id: string) => void }) {
  const s = useStore()
  const next = nextSong(s)
  const notes = useNotes(next.id)
  const open = (t: Track) => () => (unlock(), onOpen(t.id))
  return (
    <div className="screen sg-list-page">
      <header className="title">
        <h1>歌曲</h1>
        <FindButton />
      </header>
      <button className="sg-hero dusk" onClick={open(next)}>
        <Hills gates={false} />
        <span className="sg-cord" aria-hidden="true">
          {litSteps(s, next, notes).map((lit, i) => (
            <Lantern key={i} lit={lit} />
          ))}
        </span>
        <Sleeve track={next} />
        <span className="sg-hero-text">
          <strong className="kana">{next.title}</strong>
          <span>{next.artist}</span>
          <small>{next.why}</small>
        </span>
        <span className="main">{begun(s, next) ? '接著學這首' : '從這首開始'}</span>
      </button>
      {LEVELS.map((name, level) => (
        <section className="sg-shelf" key={name}>
          <h2>{name}</h2>
          <ul>
            {TRACKS.filter((t) => t.level === level).map((t) => {
              const { best } = progress(s, t)
              return (
                <li key={t.id}>
                  <button data-song={t.id} onClick={open(t)}>
                    <Sleeve track={t} />
                    <strong className="kana">{t.title}</strong>
                    <small>{t.from}</small>
                    {best > 0 && (
                      <small className="sg-best">
                        <Lantern lit />
                        抓到 {best} / {t.words.length}
                      </small>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="soft sg-legal">影片由歌手和唱片公司放在 YouTube，用 YouTube 的播放器播放，要連上網路。</p>
    </div>
  )
}

type View = 'home' | 'title' | 'words' | 'catch' | 'replay' | 'quiz' | 'lyrics'

export function SongPage({ id, start, onClose }: { id: string; start: (p: Plan) => void; onClose: () => void }) {
  const track = trackOf(id)
  const [view, setView] = useState<View>('home')
  const home = () => setView('home')
  if (view === 'title') return <Title track={track} onBack={home} />
  if (view === 'words') return <Words track={track} start={start} onBack={home} />
  if (view === 'catch' || view === 'replay') return <Catch track={track} replay={view === 'replay'} onBack={home} />
  if (view === 'quiz') return <Quiz track={track} onBack={home} onSong={() => setView('catch')} />
  if (view === 'lyrics') return <Lyrics track={track} onBack={home} />
  return <Home track={track} open={(v) => (unlock(), setView(v))} onClose={onClose} />
}

function Home({ track, open, onClose }: { track: Track; open: (v: View) => void; onClose: () => void }) {
  const s = useStore()
  const p = progress(s, track)
  const settling = useSettling(null)
  const notes = useNotes(track.id)
  const kana = useMemo(() => kanaOfSong(track), [track])
  const known = kana.filter((c) => isKnown(s.cards, c)).length
  const lines = useMemo(() => parseLyrics(notes.text).length, [notes.text])
  const caught = track.words.filter((w) => w.kana in notes.taps).length
  const lit = litSteps(s, track, notes)
  const steps: { view: View; name: string; note: string }[] = [
    { view: 'title', name: '歌名拆解', note: `${track.zh}，重點：${track.grammar.point}` },
    { view: 'words', name: '認字', note: `${track.words.length} 個歌裡的字，假名你會 ${known} / ${kana.length}` },
    { view: 'catch', name: '聽歌抓字', note: p.best ? `最多抓到 ${p.best} / ${track.words.length}，上次 ${p.last}` : '放影片，聽到哪個字就拍哪張牌' },
    { view: 'quiz', name: '小考', note: p.quiz ? `最好答對 ${p.quiz}%` : '看懂、聽懂、拼得出來' },
    { view: 'lyrics', name: '逐句練習', note: lines ? `${lines} 句，標好 ${Math.min(lines, notes.marks.length)} 句` : '貼上你自己的歌詞，一句一句反覆聽' },
  ]
  const next = steps.find((x) => (x.view === 'title' ? !p.title : x.view === 'catch' ? !p.best : x.view === 'quiz' ? !p.quiz : false)) ?? steps[2]!
  return (
    <main className={`screen sg-home ${settling}`} style={lookOf(track)}>
      {/* The whole top is the record's sleeve. */}
      <header className="sg-top">
        <Obi track={track} />
        <div>
          <button className="round round-clear" aria-label="回到歌曲" onClick={onClose}>
            <Icon name="back" />
          </button>
          <Motif track={track} />
          <h1 className="kana">{track.title}</h1>
          <p>{track.artist}</p>
          <p>
            <small>
              {track.from}，{track.year} 年
            </small>
          </p>
          <button className="main" onClick={() => open(next.view)}>
            {next.view === 'catch' ? (p.best ? '再聽一次，多抓幾個' : '開始聽歌抓字') : `開始${next.name}`}
          </button>
        </div>
      </header>
      <ol className="sg-steps">
        {steps.map((x, i) => (
          <li key={x.view}>
            <button data-step={x.view} onClick={() => open(x.view)}>
              <Lantern lit={lit[i]!} />
              <span>
                <strong>{x.name}</strong>
                <small>{x.note}</small>
              </span>
              <Icon name="next" />
            </button>
          </li>
        ))}
        {caught > 0 && (
          <li>
            <button data-step="replay" onClick={() => open('replay')}>
              <Icon name="play" />
              <span>
                <strong>重聽抓到的字</strong>
                <small>{caught} 個字，每個都能跳回歌裡那一刻</small>
              </span>
              <Icon name="next" />
            </button>
          </li>
        )}
      </ol>
      <p className="soft sg-legal">
        {track.why}影片是{track.cut === '官方 MV' ? '官方 MV' : `官方的 ${track.cut} 版本`}，也可以<a href={youTube(track)} target="_blank" rel="noopener">在 YouTube 打開</a>。
      </p>
    </main>
  )
}

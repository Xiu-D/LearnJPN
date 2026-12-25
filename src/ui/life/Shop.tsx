import { plain } from '../../lib/study/ruby'
import { inkOn } from '../../lib/study/life'
import type { Scene } from '../../lib/study/types'
import { LanternShape } from '../shrine'

const LAMPS = [37, 61, 85, 109, 133]

/** Four kinds of house that stand side by side in an old shopping street. Each is drawn above the eave at y 74. */
const HOUSES = [
  // Under a broad tiled roof
  <g key="0">
    <path d="M12 60h146v105H12z" className="lf-wood" />
    <path d="M22 22h126q6 26 20 42l-3 8H5l-3-8Q16 48 22 22z" className="gate-roof" />
    <path d="M40 24q-2 24-10 44M62 24q-1 24-5 44M85 24v44M108 24q1 24 5 44M130 24q2 24 10 44" className="lf-tiles" />
    <path d="M16 17h138v8H16z" className="gate-roof" />
  </g>,
  // With its gable to the street
  <g key="1">
    <path d="M14 66L85 16l71 50v99H14z" className="lf-plaster" />
    <path d="M14 82h142v5H14zM30 60h5v105h-5zM135 60h5v105h-5z" className="lf-beam" />
    <path d="M85 4l83 57-6 10L85 20 8 71 2 61z" className="gate-roof" />
  </g>,
  // A flat front of the 1930s
  <g key="2">
    <path d="M12 18h30V8h86v10h30v147H12z" className="lf-stucco" />
    <path d="M8 16h36V5h82v11h36v7H8z" className="lf-beam" />
    <path d="M12 66h146v6H12z" className="lf-beam" />
  </g>,
  // A storehouse, white above and tiled below
  <g key="3">
    <path d="M12 40h146v125H12z" className="lf-plaster" />
    <path d="M12 118h146v47H12z" className="lf-slate" />
    <path d="M12 134l16-16 31 47M12 165l47-47M158 134l-16-16-31 47M158 165l-47-47" className="lf-namako" />
    <path d="M18 12h134l18 26-4 7H4l-4-7z" className="gate-roof" />
    <path d="M44 14L34 38M71 14l-4 24M99 14l4 24M126 14l10 24" className="lf-tiles" />
  </g>,
]
const SIGN_Y = [33, 41, 28, 47]

/** The sign's letters, never wider than its board. */
const Board = ({ text, y }: { text: string; y: number }) => {
  const size = Math.min(20, 104 / [...text].length)
  return (
    <g>
      <rect x="27" y={y} width="116" height="28" rx="3" className="wood-dark" />
      <rect x="29.500" y={y + 2.5} width="111" height="23" rx="1.500" className="wood" />
      <text x="85" y={y + 14 + size * 0.36} textAnchor="middle" fontSize={size} className="kana lf-sign">
        {text}
      </text>
    </g>
  )
}

/** One shop in a 170 by 165 box with its feet at the bottom. A lamp under the eave for each part that is done. */
export function ShopShape({ scene, lit, lighting }: { scene: Scene; lit: boolean[]; lighting?: number }) {
  const kind = scene.order % HOUSES.length
  return (
    <g className={lit.every(Boolean) ? 'lf-shop lf-full' : 'lf-shop'}>
      {HOUSES[kind]}
      <path d="M40 100h90v65H40z" className="lf-inside" />
      <path d="M46 138h78v5H46z" className="lf-shelf" />
      <path d="M18 104h15v30H18zM137 104h15v30h-15z" className="lf-window" />
      <path d="M25.500 104v30M18 119h15M144.500 104v30M137 119h15" className="lf-pane" />
      <Board text={plain(scene.sign)} y={SIGN_Y[kind]!} />
      <path d="M34 100.500h102" className="lf-pole" />
      <g className="lf-noren" style={{ fill: scene.color }}>
        <path d="M39 101h22.300v36q-11 2.500-22.300 0zM62.300 101h22.200v37q-11 2.500-22.200 0zM85.500 101h22.200v37q-11 2.500-22.200 0zM108.700 101H131v36q-11 2.500-22.300 0z" />
      </g>
      <circle cx="85" cy="119" r="14" fill={inkOn(scene.color) === '#fff' ? '#fff' : '#fffdf5'} />
      <text x="85" y="125.500" textAnchor="middle" fontSize="17" className="pic">
        {scene.pic}
      </text>
      {LAMPS.map((x, i) => (
        <g key={x} transform={`translate(${x - 7.6} 75) scale(.38)`} className={lighting === i ? 'lighting' : undefined}>
          <LanternShape lit={lit[i]!} />
        </g>
      ))}
    </g>
  )
}

export const Shop = (props: Parameters<typeof ShopShape>[0]) => (
  <svg viewBox="0 0 170 165" className="lf-shop-svg" aria-hidden="true">
    <ShopShape {...props} />
  </svg>
)

/** The stall at the start of the street, where numbers are called out. */
export const Stall = () => (
  <svg viewBox="0 0 170 165" className="lf-shop-svg" aria-hidden="true">
    <path d="M28 62h6v103h-6zM136 62h6v103h-6z" className="lf-beam" />
    <path d="M34 78h102v44H34z" className="lf-inside" />
    <text x="85" y="111" textAnchor="middle" fontSize="24" className="kana lf-numbers">
      一二三
    </text>
    <path d="M18 118h134v9H18z" className="wood-dark" />
    <path d="M24 127h122v32H24z" className="wood" />
    <text x="85" y="150" textAnchor="middle" fontSize="19" className="kana lf-sign">
      数字
    </text>
    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
      <path key={i} d={`M${29 + i * 16} 34h16L${36 + i * 19.4} 72q-9.700 9-19.400 0z`} className={i % 2 ? 'lf-cloth' : 'gate-red'} />
    ))}
  </svg>
)

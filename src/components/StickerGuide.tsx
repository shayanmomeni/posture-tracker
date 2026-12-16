import { STICKERS } from '../lib/metrics'

// Simple side-view drawing that shows where each sticker goes.
const POS: Record<string, [number, number]> = {
  c7: [44, 21], acromion: [50, 25], asis: [59, 50], psis: [42, 47], knee: [51, 72], ankle: [49, 92],
}

export function StickerGuide() {
  return (
    <div className="card">
      <h3>Where the stickers go (side that faces the camera)</h3>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <svg viewBox="20 2 60 98" style={{ width: 130, flex: 'none' }}>
          <g fill="none" stroke="#8a98a3" strokeWidth={1.2} strokeLinejoin="round">
            <ellipse cx={52} cy={11} rx={6} ry={7} />
            <path d="M48 18 Q42 22 43 34 Q40 44 43 52 Q44 62 47 72 Q46 82 47 92 L45 96 L60 96 L54 92 Q56 80 55 72 Q60 60 59 50 Q60 40 57 30 Q57 22 54 18" />
            <path d="M50 26 Q49 40 52 50" />
          </g>
          <text x={66} y={12} fontSize={4} fill="#8a98a3">face →</text>
          {STICKERS.map((s) => (
            <circle key={s.key} cx={POS[s.key][0]} cy={POS[s.key][1]} r={2.2} fill={s.color} stroke="#000" strokeWidth={0.5} />
          ))}
        </svg>
        <ul className="list grow small">
          {STICKERS.map((s) => (
            <li key={s.key}>
              <span style={{ width: 12, height: 12, borderRadius: 6, background: s.color, display: 'inline-block', marginRight: 6 }} />
              <b>{s.label}.</b> {s.where}
            </li>
          ))}
        </ul>
      </div>
      <p className="small dim" style={{ marginTop: 8 }}>
        Use bright stickers (neon green or pink), about 1.5–2 cm. Very small stickers are hard to see from 3 m. Ask your physio to show you the ASIS and PSIS spots once. ASIS and PSIS are needed for pelvic tilt. The others are optional.
      </p>
    </div>
  )
}

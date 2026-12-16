import { useRoute } from './router'
import { Charts } from './screens/Charts'
import { Compare } from './screens/Compare'
import { Exercises } from './screens/Exercises'
import { Home } from './screens/Home'
import { MoveCam } from './screens/MoveCam'
import { History, SessionDetail } from './screens/Progress'
import { Report } from './screens/Report'
import { SettingsScreen } from './screens/Settings'
import { Setup } from './screens/Setup'
import { Tests } from './screens/Tests'
import { CheckScreen } from './screens/check/Check'

const ICON: Record<string, string> = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  check: 'M4 7h3l2-2h6l2 2h3v12H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  progress: 'M4 19V5M4 19h16M7 15l4-5 3 3 5-7',
  tests: 'M9 3h6v3H9zM6 5h12v16H6zM9 11h6M9 15h6',
  exercises: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
}
const TABS = [
  { path: '', label: 'Home', icon: 'home', match: [''] },
  { path: 'check', label: 'Check', icon: 'check', match: ['check'] },
  { path: 'history', label: 'Progress', icon: 'progress', match: ['history', 'compare', 'charts', 'session', 'report'] },
  { path: 'tests', label: 'Tests', icon: 'tests', match: ['tests', 'movecam'] },
  { path: 'exercises', label: 'Exercises', icon: 'exercises', match: ['exercises'] },
]

export function App() {
  const route = useRoute()
  const top = route[0] ?? ''
  let screen: React.ReactNode
  let bar = true
  switch (top) {
    case 'setup': screen = <Setup />; break
    case 'check': screen = <CheckScreen key="check" />; bar = false; break
    case 'history': screen = <History />; break
    case 'session': screen = <SessionDetail id={Number(route[1])} />; break
    case 'compare': screen = <Compare />; break
    case 'charts': screen = <Charts />; break
    case 'tests': screen = <Tests />; break
    case 'movecam': screen = <MoveCam key={route[1]} mode={(route[1] as 'squat-side' | 'squat-front' | 'bend') ?? 'squat-side'} />; bar = false; break
    case 'exercises': screen = <Exercises />; break
    case 'settings': screen = <SettingsScreen />; break
    case 'report': screen = <Report />; break
    default: screen = <Home />
  }
  return (
    <div className="app">
      {screen}
      {bar && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <a key={t.label} href={`#/${t.path}`} className={t.match.includes(top) ? 'on' : ''}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={ICON[t.icon]} /></svg>
              {t.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}

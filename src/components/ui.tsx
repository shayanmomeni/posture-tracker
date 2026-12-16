import { useEffect, useRef, useState, type ReactNode } from 'react'
import { saveFile } from '../lib/image'
import { back } from '../router'

export function TopBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <div className="topbar noprint">
      <button className="back" aria-label="Back" onClick={onBack ?? back}>‹</button>
      <h1 className="grow">{title}</h1>
      {right}
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Number box. Keeps what you type while you type (so you can clear it), and reports valid numbers. */
export function NumInput({ value, onChange, step = 'any', placeholder }: { value: number | undefined; onChange: (v: number | undefined) => void; step?: string; placeholder?: string }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(value == null ? '' : String(value))
  }, [value])
  return (
    <input
      type="number" inputMode="decimal" step={step} placeholder={placeholder}
      value={text}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false
        setText(value == null ? '' : String(value))
      }}
      onChange={(e) => {
        setText(e.target.value)
        const n = e.target.value === '' ? undefined : Number(e.target.value.replace(',', '.'))
        if (n === undefined || Number.isFinite(n)) onChange(n)
      }}
    />
  )
}

export const Disclaimer = () => (
  <p className="disclaimer">This app is a personal tracking tool. It is not a medical device and does not give a diagnosis. Talk to your physiotherapist or doctor about pain and treatment.</p>
)

/**
 * Button that makes a file (which can take a while) and then saves it.
 * If iOS wants a fresh tap for the share sheet, the button turns into "Tap to save".
 */
export function SaveButton({ label, make, onSaved, className = 'btn' }: { label: string; make: () => Promise<{ blob: Blob; name: string }>; onSaved?: () => void; className?: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'ready'>('idle')
  const file = useRef<{ blob: Blob; name: string } | null>(null)
  const click = async () => {
    try {
      if (state === 'ready' && file.current) {
        const r = await saveFile(file.current.blob, file.current.name)
        if (r !== 'cancelled') {
          setState('idle')
          onSaved?.()
        }
        return
      }
      setState('busy')
      file.current = await make()
      const r = await saveFile(file.current.blob, file.current.name, true)
      if (r === 'need-tap') return setState('ready')
      setState('idle')
      if (r !== 'cancelled') onSaved?.()
    } catch (e) {
      setState('idle')
      alert('That did not work: ' + (e as Error).message)
    }
  }
  return (
    <button className={className + (state === 'ready' ? ' primary' : '')} disabled={state === 'busy'} onClick={click}>
      {state === 'busy' ? 'Working…' : state === 'ready' ? 'Ready ✓ Tap again to save the file' : label}
    </button>
  )
}

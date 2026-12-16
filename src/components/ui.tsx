import type { ReactNode } from 'react'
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

export function NumInput({ value, onChange, step = 'any', placeholder }: { value: number | undefined; onChange: (v: number | undefined) => void; step?: string; placeholder?: string }) {
  return (
    <input
      type="number" inputMode="decimal" step={step} placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
    />
  )
}

export const Disclaimer = () => (
  <p className="disclaimer">This app is a personal tracking tool. It is not a medical device and does not give a diagnosis. Talk to your physiotherapist or doctor about pain and treatment.</p>
)

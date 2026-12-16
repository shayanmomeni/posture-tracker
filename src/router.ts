// Tiny hash router. Works on GitHub Pages without server rules.
import { useEffect, useState } from 'react'

const read = () => window.location.hash.replace(/^#\/?/, '')

export function useRoute(): string[] {
  const [path, setPath] = useState(read)
  useEffect(() => {
    const on = () => {
      setPath(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return path.split('/').filter(Boolean)
}

export const nav = (path: string) => {
  window.location.hash = '/' + path
}
export const back = () => window.history.back()

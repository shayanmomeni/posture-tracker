import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { DEFAULT_SETTINGS, allSessions, db, getSettings, type Session, type Settings } from './db'

export function useSettings(): Settings | undefined {
  return useLiveQuery(() => getSettings(), [])
}

export function useSessions(): Session[] | undefined {
  return useLiveQuery(() => allSessions(), [])
}

/** Object URL for a blob, cleaned up automatically. */
export function useBlobUrl(blob: Blob | undefined | null): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) {
      setUrl(undefined)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export function usePhotos(sessionId: number | undefined) {
  return useLiveQuery(() => (sessionId ? db.photos.where('sessionId').equals(sessionId).toArray() : []), [sessionId])
}

export { DEFAULT_SETTINGS }

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

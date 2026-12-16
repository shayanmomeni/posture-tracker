// Calendar file with a weekly reminder. iOS web apps cannot send reliable notifications.
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** weekday: 0 = Sunday ... 6 = Saturday. time: "HH:MM" local. */
export function buildIcs(weekday: number, time: string, from = new Date()): string {
  const [hh, mm] = time.split(':').map(Number)
  const start = new Date(from)
  start.setHours(hh, mm, 0, 0)
  while (start.getDay() !== weekday || start <= from) start.setDate(start.getDate() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  const local = (d: Date) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`
  const end = new Date(start.getTime() + 20 * 60000)
  const stamp = from.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Posture Tracker//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:posture-weekly-check-${stamp}@posture-tracker`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${local(start)}`,
    `DTEND:${local(end)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${DAYS[weekday]}`,
    'SUMMARY:Weekly posture check',
    'DESCRIPTION:Open Posture Tracker. Same place\\, same light\\, same clothes. Before breakfast and training.',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Weekly posture check',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

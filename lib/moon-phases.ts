import { MOON_DAYS_2026, MOON_DAYS_2027 } from "./moon-phase-data"

const phases = {
  new: { type: "new", icon: "/moon-phase/new-moon.png", name: "新月" },
  full: { type: "full", icon: "/moon-phase/full-moon.png", name: "满月" },
} as const

const moonDays = [...MOON_DAYS_2026, ...MOON_DAYS_2027]
export const moonPhaseYears = [...new Set(moonDays.map(({ date }) => Number(date.slice(0, 4))))]
export const moonPhaseMap = Object.fromEntries(moonDays.map(({ date, type }) => [date, phases[type]]))

"use client"

import { useEffect, useState } from "react"

// PWA 可能跨过午夜一直打开，也可能隔几天才回到前台。
export function useLocalToday() {
  const [today, setToday] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function refreshDate() {
      clearTimeout(timer)
      const current = new Date()
      setToday(current)
      const nextDay = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1)
      timer = setTimeout(refreshDate, nextDay.getTime() - current.getTime())
    }
    refreshDate()
    document.addEventListener("visibilitychange", refreshDate)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", refreshDate)
    }
  }, [])
  return today
}

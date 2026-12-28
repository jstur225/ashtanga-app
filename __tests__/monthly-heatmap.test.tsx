import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { MonthlyHeatmap } from "@/components/journal/MonthlyHeatmap"
import { moonPhaseMap } from "@/lib/moon-phases"
import { MOON_DAYS as weappMoonDays } from "@/weapp/services/moon-days"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderMonth(year: number, month: number) {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(year, month - 1, 1, 12))
  render(
    <MonthlyHeatmap
      practiceHistory={[]}
      practiceOptions={[]}
      onDayClick={vi.fn()}
      onOpenFakeDoor={vi.fn()}
      onAddRecord={vi.fn()}
      votedCloud={false}
      syncStatus="idle"
      user={null}
      onOpenXiaohongshuModal={vi.fn()}
      hasNewXhsMessage={false}
      onReadInvite={vi.fn()}
    />,
  )
}

function dayButton(day: number) {
  return screen.getByRole("button", { name: String(day) }) as HTMLButtonElement
}

it("2027 年的 13 次新月和 12 次满月与小程序逐日一致", () => {
  const entries = Object.entries(moonPhaseMap).filter(([date]) => date.startsWith("2027-"))
  const expected = Object.entries(weappMoonDays).filter(([date]) => date.startsWith("2027-"))
  expect(entries.filter(([, phase]) => phase.type === "new")).toHaveLength(13)
  expect(entries.filter(([, phase]) => phase.type === "full")).toHaveLength(12)
  expect(Object.fromEntries(entries.map(([date, phase]) => [date, phase.type])))
    .toEqual(Object.fromEntries(expected))
})

it("从 2026 年 12 月翻到 2027 年 1 月，显示月相图标并可查看新月提示", () => {
  renderMonth(2026, 12)
  expect(dayButton(24).style.backgroundImage).toContain("full-moon.png")
  fireEvent.click(screen.getByLabelText("下个月"))
  expect(screen.getByText("2027年1月")).toBeTruthy()
  expect(dayButton(7).disabled).toBe(true)
  expect(dayButton(8).style.backgroundImage).toContain("new-moon.png")
  expect(dayButton(22).style.backgroundImage).toContain("full-moon.png")
  fireEvent.click(dayButton(8))
  expect(screen.getByText(/新月Moon Day/)).toBeTruthy()
})

it("2027 年 9 月同时标出两次新月和一次满月", () => {
  renderMonth(2027, 9)
  expect(dayButton(1).style.backgroundImage).toContain("new-moon.png")
  expect(dayButton(30).style.backgroundImage).toContain("new-moon.png")
  expect(dayButton(16).style.backgroundImage).toContain("full-moon.png")
  fireEvent.click(dayButton(16))
  expect(screen.getByText(/满月Moon Day/)).toBeTruthy()
})

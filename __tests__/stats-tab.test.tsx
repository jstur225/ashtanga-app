import React, { type ComponentProps } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { StatsTab } from "@/components/stats/StatsTab"
import { readYear } from "@/lib/annual/source"
import type { PracticeOption, PracticeRecord, UserProfile } from "@/hooks/usePracticeData"

vi.mock("@/lib/annual/source", () => ({ readYear: vi.fn() }))

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: new Proxy(
    {},
    {
      get: (_target: unknown, tag: string) => {
        const Component = ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => {
          const safeProps = { ...props }
          delete (safeProps as Record<string, unknown>).initial
          delete (safeProps as Record<string, unknown>).animate
          delete (safeProps as Record<string, unknown>).exit
          delete (safeProps as Record<string, unknown>).transition
          return React.createElement(tag, safeProps, children)
        }
        return Component
      },
    },
  ),
}))

vi.mock("@/components/PWAInstallBanner", () => ({
  PWAInstallBanner: () => <div data-testid="pwa-banner" />,
}))

vi.mock("@/hooks/usePWAInstall", () => ({
  usePWAInstall: () => ({ promptInstall: vi.fn().mockResolvedValue(false) }),
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function record(overrides: Partial<PracticeRecord> = {}): PracticeRecord {
  return {
    id: `record-${Math.random().toString(36).slice(2, 8)}`,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    date: "2026-06-01",
    type: "一序列",
    duration: 3600,
    notes: "",
    photos: [],
    ...overrides,
  }
}

const profile: UserProfile = {
  id: "profile-1",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  name: "练习者",
  signature: "练习、练习",
  avatar: null,
}

function createProps(
  overrides: Partial<ComponentProps<typeof StatsTab>> = {},
): ComponentProps<typeof StatsTab> {
  return {
    practiceHistory: [],
    practiceOptions: [],
    profile,
    membership: null,
    membershipLoading: false,
    onOpenSettings: vi.fn(),
    onOpenMembership: vi.fn(),
    onOpenFakeDoor: vi.fn(),
    showXiaohongshuModal: false,
    setShowXiaohongshuModal: vi.fn(),
    user: null,
    showPWAInstallTutorial: false,
    setShowPWAInstallTutorial: vi.fn(),
    ...overrides,
  }
}

describe("StatsTab", () => {
  it("身份未确定时禁用手账，切换账号后关闭旧手账并取消请求", async () => {
    const props = createProps({ user: { id: "account-a" } })
    const { rerender } = render(<StatsTab {...props} reportLoading />)
    expect((screen.getByText("2026 年度手账") as HTMLButtonElement).disabled).toBe(true)
    vi.mocked(readYear).mockImplementationOnce(() => new Promise(() => {}))
    rerender(<StatsTab {...props} />)
    fireEvent.click(screen.getByText("2026 年度手账"))
    await screen.findByText(/正在生成年度回顾/)
    const [owner, , signal] = vi.mocked(readYear).mock.calls.at(-1)!
    expect(owner).toBe("account-a")
    rerender(<StatsTab {...props} user={{ id: "account-b" }} />)
    expect(signal.aborted).toBe(true)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("云端查询失败时允许重试，读取成功后才显示空态", async () => {
    vi.mocked(readYear).mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce([])
    render(<StatsTab {...createProps({ user: { id: "account-b" } })} />)
    fireEvent.click(screen.getByText("2026 年度手账"))
    const retry = await screen.findByText("重新读取")
    expect(screen.queryByText(/年还没有练习记录/)).toBeNull()
    fireEvent.click(retry)
    expect(await screen.findByText(/年还没有练习记录/)).toBeTruthy()
    expect(screen.queryByText("保存本张")).toBeNull()
  })

  it("没有记录时也能预览 2027 全年和全部月相，再切回 2026", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 28))
    render(<StatsTab {...createProps()} />)
    expect(screen.getByText("2026")).toBeTruthy()
    expect(screen.getByLabelText("上一年").hasAttribute("disabled")).toBe(true)
    fireEvent.click(screen.getByLabelText("下一年"))
    expect(screen.getByText("2027")).toBeTruthy()
    expect(screen.getByLabelText("下一年").hasAttribute("disabled")).toBe(true)
    expect(screen.getByText("暂无练习数据")).toBeTruthy()
    expect(screen.getAllByTitle(/^2027-/)).toHaveLength(365)
    expect(screen.getAllByTitle(/新月$/)).toHaveLength(13)
    expect(screen.getAllByTitle(/满月$/)).toHaveLength(12)
    expect(screen.getByTitle("2027-09-30: 新月").style.backgroundImage).toContain("new-moon.png")
    fireEvent.click(screen.getByLabelText("上一年"))
    expect(screen.getByText("2026")).toBeTruthy()
    expect(screen.getByTitle("2026-12-24: 满月")).toBeTruthy()
    expect(screen.queryByTitle(/^2027-/)).toBeNull()
  })

  it("元旦自动显示 2027，切回 2026 只切换热力图，累计天数不变", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59))
    const practiceHistory = [record({ date: "2026-12-24" }), record({ date: "2027-01-08" })]
    render(<StatsTab {...createProps({ practiceHistory })} />)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByText("2027")).toBeTruthy()
    expect(screen.getByTitle("2027-01-08: 60 分钟 · 新月")).toBeTruthy()
    expect(screen.getByText("总熬汤天数").parentElement?.textContent).toBe("2总熬汤天数")
    fireEvent.click(screen.getByLabelText("上一年"))
    expect(screen.getByTitle("2026-12-24: 60 分钟 · 满月")).toBeTruthy()
    expect(screen.getByText("总熬汤天数").parentElement?.textContent).toBe("2总熬汤天数")
    expect(screen.queryByText("暂无练习数据")).toBeNull()
  })

  it("有数据时显示总熬汤天数、总时数和平均分钟", () => {
    const records = [
      record({ date: "2026-06-01", duration: 3600 }),
      record({ date: "2026-06-02", duration: 1800 }),
    ]
    render(<StatsTab {...createProps({ practiceHistory: records })} />)
    expect(screen.getByText("总熬汤天数")).toBeTruthy()
    expect(screen.getByText("总熬汤时长（小时）")).toBeTruthy()
    expect(screen.getByText("平均分钟")).toBeTruthy()
  })

  it("免费用户显示 FREE 标签和升级入口", () => {
    render(<StatsTab {...createProps()} />)
    expect(screen.getByText("FREE")).toBeTruthy()
    expect(screen.getByText("升级 Pro 解锁更多功能")).toBeTruthy()
  })

  it("Pro 用户显示 PRO 标签和会员到期信息", () => {
    render(
      <StatsTab
        {...createProps({
          membership: {
            is_active: true,
            expires_at_formatted: "2026-12-31",
            days_remaining: 200,
            type: "year",
          },
        })}
      />,
    )
    expect(screen.getByText("PRO")).toBeTruthy()
    expect(screen.getByText(/Pro 有效期至/)).toBeTruthy()
    expect(screen.getByText(/200天/)).toBeTruthy()
  })

  it("会员加载中显示加载状态", () => {
    render(<StatsTab {...createProps({ membershipLoading: true })} />)
    expect(screen.getByText("正在加载会员状态...")).toBeTruthy()
  })

  it("点击设置按钮触发 onOpenSettings", () => {
    const onOpenSettings = vi.fn()
    render(<StatsTab {...createProps({ onOpenSettings })} />)
    fireEvent.click(screen.getByLabelText("打开设置"))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it("免费用户点击升级触发 onOpenMembership", () => {
    const onOpenMembership = vi.fn()
    render(<StatsTab {...createProps({ onOpenMembership })} />)
    fireEvent.click(screen.getByText("升级 Pro 解锁更多功能"))
    expect(onOpenMembership).toHaveBeenCalledTimes(1)
  })
})

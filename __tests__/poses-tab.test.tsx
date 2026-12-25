import React from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PosesTab } from "@/components/PosesTab"
import { POSES } from "@/lib/pose-data"
import { getPosePronunciation } from "@/lib/pose-pronunciation"
import { toast } from "sonner"
import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"

vi.mock("sonner", () => ({ toast: vi.fn() }))

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: { div: "div" },
}))

vi.mock("@/lib/analytics", () => ({
  trackEvent: vi.fn(),
}))

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe("PosesTab", () => {
  it("拜日读各步口令，缺少独立读音的三式不借用相邻录音", () => {
    const missing = POSES.filter(pose => !getPosePronunciation(pose))
    expect(missing.map(pose => pose.name)).toEqual([
      "Parivṛtta Trikoṇāsana", "Parivṛtta Pārśvakoṇāsana", "Utthita Pārśvasahita (2)",
    ])
    const files = new Set<string>()
    const folder = join(__dirname, "..", "public", "audio", "poses")
    for (const pose of POSES) {
      const src = getPosePronunciation(pose)
      if (src) {
        const filename = src.split("?")[0].replace("/audio/poses/", "")
        expect(statSync(join(folder, filename)).size, src).toBeGreaterThan(1024)
        files.add(filename)
      }
      if (pose.section.startsWith("surya-")) {
        const step = pose.name === "Samasthitiḥ" ? 0 : pose.order - 1
        expect(src).toBe(`/audio/poses/count-${step}.mp3`)
      }
    }
    expect(files).toEqual(new Set(readdirSync(folder).filter(name => name.endsWith(".mp3"))))
  })

  it("仅预加载当前详情，播放后再点可重播，切换或关闭后停播", async () => {
    const play = vi.fn().mockResolvedValue(undefined)
    const pause = vi.fn()
    const audio = { play, pause, currentTime: 0 }
    const AudioMock = vi.fn(function () { return audio })
    vi.stubGlobal("Audio", AudioMock)
    render(<PosesTab />)
    fireEvent.click(screen.getByRole("button", { name: "站立体式" }))
    expect(AudioMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText("手抓脚趾前弯式"))
    const speaker = () => screen.getByRole("button", { name: /梵文发音/ })
    expect(AudioMock).toHaveBeenCalledWith("/audio/poses/padangusthasana.mp3?v=2")
    expect(play).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(speaker()) })
    expect(AudioMock).toHaveBeenCalledOnce()
    audio.currentTime = 0.5
    fireEvent.click(speaker())
    expect(audio.currentTime).toBe(0)
    expect(play).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole("button", { name: "下一个体式" }))
    expect(pause).toHaveBeenCalledTimes(1)
    expect(AudioMock).toHaveBeenLastCalledWith("/audio/poses/padahastasana.mp3?v=2")
    fireEvent.click(speaker())
    fireEvent.click(screen.getByRole("button", { name: "返回体式库" }))
    expect(pause).toHaveBeenCalledTimes(2)
  })

  it("未收录时只提示，不请求其他体式的音频", () => {
    const AudioMock = vi.fn()
    vi.stubGlobal("Audio", AudioMock)
    render(<PosesTab />)
    fireEvent.click(screen.getByText("站立体式"))
    for (const title of ["反三角式", "反侧角式", "手抓脚趾延展式 (2)"]) {
      fireEvent.click(screen.getByText(title))
      fireEvent.click(screen.getByRole("button", { name: /梵文发音/ }))
      expect(toast).toHaveBeenCalledWith("这个体式的发音还未收录")
      fireEvent.click(screen.getByRole("button", { name: "返回体式库" }))
    }
    expect(toast).toHaveBeenCalledTimes(3)
    expect(AudioMock).not.toHaveBeenCalled()
  })

  it("弱网超时后停止等待，下一次点读重新加载", async () => {
    vi.useFakeTimers()
    const play = vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue(undefined)
    const pause = vi.fn()
    const AudioMock = vi.fn(function () { return { play, pause, currentTime: 0 } })
    vi.stubGlobal("Audio", AudioMock)
    render(<PosesTab />)
    fireEvent.click(screen.getByText("Ekam"))
    const speaker = screen.getByRole("button", { name: /梵文发音/ })
    fireEvent.click(speaker)
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(pause).toHaveBeenCalledOnce()
    expect(speaker.getAttribute("aria-busy")).toBe("false")
    expect(toast).toHaveBeenCalledWith("发音播放失败，请重试")
    fireEvent.click(speaker)
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(AudioMock).toHaveBeenCalledTimes(2)
    expect(toast).toHaveBeenCalledOnce()
  })

  it("首次点击立即反馈，慢网才显示文字，连点只播放一次，播完恢复", async () => {
    vi.useFakeTimers()
    let start!: () => void
    const play = vi.fn(() => new Promise<void>(resolve => { start = resolve }))
    const audio = { play, pause: vi.fn(), currentTime: 0, onended: null as (() => void) | null }
    vi.stubGlobal("Audio", vi.fn(function () { return audio }))
    render(<PosesTab />)
    fireEvent.click(screen.getByText("Ekam"))
    const speaker = () => screen.getByRole("button", { name: /梵文发音/ })
    fireEvent.click(speaker())
    expect(speaker().getAttribute("aria-busy")).toBe("true")
    await act(() => vi.advanceTimersByTimeAsync(500))
    expect(screen.queryByText("正在加载发音…")).toBeNull()
    fireEvent.click(speaker())
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText("正在加载发音…")).toBeTruthy()
    expect(play).toHaveBeenCalledOnce()
    await act(async () => start())
    expect(speaker().getAttribute("aria-busy")).toBe("false")
    expect(screen.queryByText("正在加载发音…")).toBeNull()
    expect(speaker().className).toContain("text-white")
    act(() => audio.onended?.())
    expect(speaker().className).not.toContain("text-white")
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(toast).not.toHaveBeenCalled()
  })

  it("加载中退到后台后不再出声、显示等待提示或弹错", async () => {
    vi.useFakeTimers()
    const play = vi.fn().mockReturnValue(new Promise(() => {}))
    const pause = vi.fn()
    vi.stubGlobal("Audio", vi.fn(function () { return { play, pause, currentTime: 0 } }))
    render(<PosesTab />)
    fireEvent.click(screen.getByText("Ekam"))
    const speaker = screen.getByRole("button", { name: /梵文发音/ })
    fireEvent.click(speaker)
    expect(pause).not.toHaveBeenCalled()
    fireEvent(window, new Event("pagehide"))
    expect(pause).toHaveBeenCalledOnce()
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(screen.queryByText("正在加载发音…")).toBeNull()
    expect(toast).not.toHaveBeenCalled()
  })

  it("站立体式卡片和详情显示梵文、中文名及完整分解", () => {
    render(<PosesTab />)

    fireEvent.click(screen.getByRole("button", { name: "站立体式" }))
    expect(screen.getByText("手抓脚趾前弯式")).toBeTruthy()
    expect(screen.queryByText("Pādāṅguṣṭhāsana")).toBeNull()

    const poseImage = screen.getByRole("img", { name: "Pādāṅguṣṭhāsana" })
    fireEvent.click(poseImage.closest("button")!)

    expect(screen.getByRole("heading", { name: "Pādāṅguṣṭhāsana" })).toBeTruthy()
    expect(screen.getAllByText("手抓脚趾前弯式")).toHaveLength(2)
    expect(screen.getByText("VINYASA 总数")).toBeTruthy()
    expect(screen.getByText("鼻尖")).toBeTruthy()
    expect(screen.getByText("nāsāgre")).toBeTruthy()
    expect(screen.getByText("前弯，头靠近两膝之间，腿打直。")).toBeTruthy()
    expect(screen.getByText("-")).toBeTruthy()
    expect(screen.queryByText("回")).toBeNull()
    expect(screen.getByText("体式库以动作解析为主，与实际练习中的串联有所差别。内容来源为网络资料人工整理，如果有错漏，可联系开发者修正，Namaste🙏")).toBeTruthy()
  })

  it("不显示搜索框，分类切换仍可用", () => {
    render(<PosesTab />)

    expect(screen.queryByPlaceholderText("搜索中文名或梵文名")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "坐立体式" }))
    expect(screen.getByRole("img", { name: "Dandasana" })).toBeTruthy()
  })

  it("第 14、15、16 章分别突出各自的体位法位置", () => {
    const phase1 = POSES.find(pose => pose.sourceFilename.endsWith("utthita-hasta-padangusthasana-01.png"))
    const phase2 = POSES.find(pose => pose.sourceFilename.endsWith("utthita-hasta-padangusthasana-02.png"))
    const phase3 = POSES.find(pose => pose.sourceFilename.endsWith("utthita-hasta-padangusthasana-03.png"))

    expect(phase1?.vinyasaSteps?.filter(item => item.isAsana).map(item => item.count)).toEqual(["2", "9"])
    expect(phase2?.vinyasaSteps?.filter(item => item.isAsana).map(item => item.count)).toEqual(["4", "11"])
    expect(phase3?.vinyasaSteps?.filter(item => item.isAsana).map(item => item.count)).toEqual(["7", "14"])
    expect(phase1?.vinyasaSteps).not.toBe(phase2?.vinyasaSteps)
    expect(phase2?.vinyasaSteps).not.toBe(phase3?.vinyasaSteps)
  })

  it("拜日步骤使用手册动作、呼吸和凝视点", () => {
    const suryaAEkam = POSES.find(pose => pose.sourceFilename === "surya-a/surya-a-02.png")
    const suryaBWarrior = POSES.find(pose => pose.sourceFilename === "surya-b/surya-b-08.png")

    expect(suryaAEkam).toMatchObject({
      name: "Ekam",
      action: "双手举过头合十，微微抬头。",
      breath: "吸气",
      drishti: "眉心",
      vinyasaCount: 9,
      vinyasaStep: "1",
    })
    expect(suryaBWarrior).toMatchObject({
      cueName: "英雄式 A（右侧）",
      drishti: "指尖",
      vinyasaCount: 17,
    })
  })

  it("拜日详情使用与站立体式一致的 Vinyasa 步骤卡", () => {
    render(<PosesTab />)

    fireEvent.click(screen.getByRole("img", { name: "Ekam" }).closest("button")!)

    expect(screen.getByText("VINYASA 分解")).toBeTruthy()
    expect(screen.getByText("V1")).toBeTruthy()
    expect(screen.getByText("吸气")).toBeTruthy()
    expect(screen.getByText("看眉心")).toBeTruthy()
    expect(screen.getByText("双手举过头合十，微微抬头。")).toBeTruthy()
    expect(screen.queryByText("动作解析")).toBeNull()
  })

  it("坐立体式详情页显示手册动作说明和统一说明", () => {
    render(<PosesTab />)

    fireEvent.click(screen.getByRole("button", { name: "坐立体式" }))
    fireEvent.click(screen.getByRole("img", { name: "Dandasana" }).closest("button")!)

    expect(screen.getByRole("heading", { name: "Dandasana" })).toBeTruthy()
    expect(screen.getAllByText("山式坐立")).toHaveLength(2)
    expect(screen.getByText("VINYASA 总数")).toBeTruthy()
    expect(screen.getByText("VINYASA 分解")).toBeTruthy()
    expect(screen.getByText("跳到正中间，腿打直，手放臀部两边地板（看鼻尖）")).toBeTruthy()
    expect(screen.queryByText("动作提示整理中")).toBeNull()
    expect(screen.getByText("体式库以动作解析为主，与实际练习中的串联有所差别。内容来源为网络资料人工整理，如果有错漏，可联系开发者修正，Namaste🙏")).toBeTruthy()
  })
})

"use client"

import { useEffect, useState } from "react"
import AnnualReport from "./AnnualReport"
import { ANNUAL_REVIEW_YEAR } from "@/lib/annual/report"
import { BookOpen, ChevronRight } from "lucide-react"
import type { PracticeOption, PracticeRecord } from "@/hooks/usePracticeData"

type Props = {
  records: PracticeRecord[]
  options: PracticeOption[]
  user?: { id?: string } | null
  profileOwner?: string
  loading?: boolean
  isPro: boolean
  featured?: boolean
}

export function AnnualReportEntry({ records, options, user, profileOwner, loading, isPro, featured }: Props) {
  const [reportOwner, setReportOwner] = useState<string | null>(null)
  const owner = user?.id || "guest"
  const locked = loading || (!!user && !user.id) || (!user && !!profileOwner)
  useEffect(() => { setReportOwner(null) }, [owner])

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={locked}
        onClick={() => setReportOwner(owner)}
        className={featured
          ? "inline-flex shrink-0 items-center gap-1 rounded-full border border-[#d4dfce] bg-[#edf2e9] px-2.5 py-1.5 text-xs text-[#2a4b3c] transition-colors hover:bg-[#e1eadc] active:bg-[#d5e3ce] disabled:opacity-50"
          : "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e8ede7] px-3 py-2 text-xs text-[#2a4b3c] disabled:opacity-50"}
      >
        {featured ? (
          <><BookOpen size={14} strokeWidth={1.7} aria-hidden />{ANNUAL_REVIEW_YEAR}回顾</>
        ) : (
          <>{ANNUAL_REVIEW_YEAR} 年度手账 <ChevronRight size={14} aria-hidden /></>
        )}
      </button>
      {reportOwner === owner && !locked && (
        <AnnualReport
          key={owner}
          owner={user?.id}
          records={records}
          options={options}
          isPro={isPro}
          onClose={() => setReportOwner(null)}
        />
      )}
    </>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  Building2,
  ExternalLink,
  Filter,
  GraduationCap,
  Loader2,
  MapPin,
  PencilLine,
  Search,
  Sparkles,
  Wifi
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import ResumeUpload from '@/components/dashboard/features/ResumeUpload'
import FinanceLoader from '@/components/ui/FinanceLoader'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import {
  getFinancialProfile,
  searchOpportunities,
  type FinancialProfile,
  type OpportunitySearchInput,
  type OpportunitySearchResponse,
  type WorkMode
} from '@/lib/financial-client'
import { cn } from '@/lib/utils'

type ModeFilter = 'auto' | WorkMode
type SourceBucket = OpportunitySearchResponse['opportunities'][number]['source_bucket']
type OpportunityProfileDraft = {
  profession: string
  skillsCsv: string
  talentsCsv: string
  preferredMode: WorkMode
  city: string
  stateRegion: string
  country: string
  remoteRegionsCsv: string
  radiusKm: number
  minHourlyRate: number
  resumeSummary: string
  resumeText: string
}

const MODE_OPTIONS: Array<{ value: ModeFilter; label: string; icon: typeof MapPin }> = [
  { value: 'auto', label: 'Smart Match', icon: Sparkles },
  { value: 'local', label: 'Nearby', icon: MapPin },
  { value: 'remote', label: 'Remote', icon: Wifi },
  { value: 'hybrid', label: 'Hybrid', icon: Briefcase }
]

const RADIUS_OPTIONS = [10, 25, 50, 100]
const RESULT_OPTIONS = [24, 42, 60]
const SOURCE_BUCKET_ORDER: SourceBucket[] = ['hidden', 'direct', 'standard', 'popular']
const OPPORTUNITY_NOTES_STORAGE_KEY = 'burryai.opportunity-notes.v1'
type OpportunityNotes = Record<string, string>

function readStoredNotes(): OpportunityNotes {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(OPPORTUNITY_NOTES_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    const notes: OpportunityNotes = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim().length > 0) {
        notes[key] = value
      }
    }
    return notes
  } catch {
    return {}
  }
}
const SOURCE_BUCKET_LABELS: Record<SourceBucket, { title: string; description: string }> = {
  hidden: {
    title: 'Hidden and niche matches',
    description: 'Less-seen opportunities from communities, startup boards, niche boards, and social hiring posts.'
  },
  direct: {
    title: 'Direct career pages',
    description: 'Listings pulled from company career pages and ATS systems before broad job boards.'
  },
  standard: {
    title: 'Additional web matches',
    description: 'Relevant web listings that still fit, but are not as niche as the top sections.'
  },
  popular: {
    title: 'Popular boards',
    description: 'LinkedIn and Indeed fallback listings kept lower so hidden matches show first.'
  }
}
const EMPTY_PROFILE_DRAFT: OpportunityProfileDraft = {
  profession: '',
  skillsCsv: '',
  talentsCsv: '',
  preferredMode: 'hybrid',
  city: '',
  stateRegion: '',
  country: '',
  remoteRegionsCsv: '',
  radiusKm: 25,
  minHourlyRate: 0,
  resumeSummary: '',
  resumeText: ''
}

function toCsv(items: string[]): string {
  return items.join(', ')
}

function fromCsv(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  )
}

function isOpportunityProfileConfigured(params: {
  profession: string
  skillsCsv: string
  talentsCsv: string
}): boolean {
  return Boolean(
    params.profession.trim().length > 0 &&
      (params.skillsCsv.trim().length > 0 || params.talentsCsv.trim().length > 0)
  )
}

function buildOpportunityProfileDraft(profile: FinancialProfile): OpportunityProfileDraft {
  return {
    profession: profile.profession || '',
    skillsCsv: toCsv(profile.skills || []),
    talentsCsv: toCsv(profile.other_talents || []),
    preferredMode: profile.preferred_work_mode || 'hybrid',
    city: profile.city || '',
    stateRegion: profile.state_region || '',
    country: profile.country || '',
    remoteRegionsCsv: toCsv(profile.remote_regions || []),
    radiusKm: profile.opportunity_radius_km || 25,
    minHourlyRate: profile.min_hourly_rate || 0,
    resumeSummary: profile.resume_summary || '',
    resumeText: profile.resume_text || ''
  }
}

function hasResumeUploaded(draft: Pick<OpportunityProfileDraft, 'resumeSummary' | 'resumeText'>): boolean {
  return draft.resumeSummary.trim().length > 0 || draft.resumeText.trim().length > 0
}

function getAiMatchMeta(score: number) {
  if (score >= 120) {
    return {
      label: 'Top fit',
      badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100',
      scoreClass: 'text-emerald-600 dark:text-emerald-200'
    }
  }

  if (score >= 95) {
    return {
      label: 'Strong fit',
      badgeClass: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-800 dark:text-cyan-100',
      scoreClass: 'text-cyan-600 dark:text-cyan-200'
    }
  }

  if (score >= 75) {
    return {
      label: 'Good fit',
      badgeClass: 'border-violet-500/30 bg-violet-500/10 text-violet-800 dark:text-violet-100',
      scoreClass: 'text-violet-600 dark:text-violet-200'
    }
  }

  return {
    label: 'Potential fit',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-100',
    scoreClass: 'text-amber-600 dark:text-amber-200'
  }
}

function ToggleButton(props: {
  active: boolean
  label: string
  onClick: () => void
  icon?: typeof MapPin
}) {
  const Icon = props.icon

  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition',
        props.active
          ? 'border-cyan-400/80 bg-cyan-400 text-slate-950 shadow-[0_4px_14px_rgba(34,211,238,0.25)] dark:border-cyan-300/80 dark:bg-cyan-300 dark:shadow-[0_10px_24px_rgba(34,211,238,0.16)]'
          : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-400/60 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-300 dark:hover:border-cyan-400/60 dark:hover:text-slate-100'
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
      {props.label}
    </button>
  )
}

export default function DashboardOpportunitiesPage() {
  const router = useRouter()
  const { isGuest, loading: authLoading } = useAuth()

  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [showIntro, setShowIntro] = useState(false)
  const [error, setError] = useState('')
  const [searchResult, setSearchResult] = useState<OpportunitySearchResponse | null>(null)

  const [notes, setNotes] = useState<OpportunityNotes>({})
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [notesOnly, setNotesOnly] = useState(false)

  const [profileDraft, setProfileDraft] = useState<OpportunityProfileDraft>(EMPTY_PROFILE_DRAFT)

  const [filters, setFilters] = useState({
    query: '',
    mode: 'auto' as ModeFilter,
    includeInternships: true,
    includePartTime: true,
    includeFreelance: false,
    radiusKm: 25,
    maxResults: 42
  })

  const filtersRef = useRef(filters)
  filtersRef.current = filters
  const hasInitializedRef = useRef(false)

  const updateFilters = useCallback((updater: (prev: typeof filters) => typeof filters) => {
    setFilters((prev) => {
      const next = updater(prev)
      filtersRef.current = next
      return next
    })
  }, [])

  const hydrateProfileDraft = useCallback((profile: FinancialProfile) => {
    const nextDraft = buildOpportunityProfileDraft(profile)
    setProfileDraft(nextDraft)
    updateFilters((prev) => ({
      ...prev,
      radiusKm: profile.opportunity_radius_km || 25
    }))
    return nextDraft
  }, [updateFilters])

  const refreshProfileDraft = useCallback(async () => {
    const profile = await getFinancialProfile()
    return hydrateProfileDraft(profile)
  }, [hydrateProfileDraft])

  const runSearchWithDraft = useCallback(
    async (draft: OpportunityProfileDraft, overrides?: Partial<OpportunitySearchInput>) => {
      if (
        isGuest ||
        !isOpportunityProfileConfigured({
          profession: draft.profession,
          skillsCsv: draft.skillsCsv,
          talentsCsv: draft.talentsCsv
        })
      ) {
        return null
      }

      setSearching(true)
      setError('')
      try {
        const curFilters = filtersRef.current
        const payload = await searchOpportunities({
          query: (overrides?.query !== undefined ? overrides.query : curFilters.query.trim()) || undefined,
          mode: overrides?.mode || curFilters.mode,
          include_internships: overrides?.include_internships ?? curFilters.includeInternships,
          include_part_time: overrides?.include_part_time ?? curFilters.includePartTime,
          include_freelance: overrides?.include_freelance ?? curFilters.includeFreelance,
          remote_regions: overrides?.remote_regions ?? fromCsv(draft.remoteRegionsCsv),
          radius_km: Number(overrides?.radius_km ?? curFilters.radiusKm ?? draft.radiusKm ?? 25),
          max_results: Number(overrides?.max_results ?? curFilters.maxResults ?? 42),
          ...overrides
        })
        setSearchResult(payload)
        return payload
      } catch (searchError) {
        const message = searchError instanceof Error ? searchError.message : 'Failed to search opportunities'
        setError(message)
        throw searchError instanceof Error ? searchError : new Error(message)
      } finally {
        setSearching(false)
      }
    },
    [isGuest]
  )

  const runSearch = useCallback(
    async (overrides?: Partial<OpportunitySearchInput>) => {
      try {
        return await runSearchWithDraft(profileDraft, overrides)
      } catch {
        return null
      }
    },
    [profileDraft, runSearchWithDraft]
  )

  const handleResumeApplied = useCallback(
    async (updatedProfile: FinancialProfile) => {
      const fallbackDraft = hydrateProfileDraft(updatedProfile)
      let nextDraft = fallbackDraft

      try {
        nextDraft = await refreshProfileDraft()
      } catch (refreshError) {
        setError(
          refreshError instanceof Error
            ? `${refreshError.message} Profile was updated, but the latest draft could not be reloaded.`
            : 'Profile updated, but the latest draft could not be reloaded.'
        )
      }

      if (
        !isOpportunityProfileConfigured({
          profession: nextDraft.profession,
          skillsCsv: nextDraft.skillsCsv,
          talentsCsv: nextDraft.talentsCsv
        })
      ) {
        setSearchResult(null)
        return
      }

      try {
        await runSearchWithDraft(nextDraft, {
          remote_regions: fromCsv(nextDraft.remoteRegionsCsv),
          radius_km: Number(nextDraft.radiusKm || 25)
        })
      } catch {
        // Preserve the successful resume apply even if follow-up search fails.
      }
    },
    [hydrateProfileDraft, refreshProfileDraft, runSearchWithDraft]
  )

  useEffect(() => {
    if (authLoading) return
    if (isGuest) {
      setLoading(false)
      return
    }
    if (hasInitializedRef.current) return
    hasInitializedRef.current = true

    const run = async () => {
      setLoading(true)
      setError('')
      try {
        const profile = await getFinancialProfile()
        const nextDraft = hydrateProfileDraft(profile)
        if (
          isOpportunityProfileConfigured({
            profession: nextDraft.profession,
            skillsCsv: nextDraft.skillsCsv,
            talentsCsv: nextDraft.talentsCsv
          })
        ) {
          await runSearchWithDraft(nextDraft, {
            query: undefined,
            mode: 'auto',
            include_internships: true,
            include_part_time: true,
            include_freelance: false,
            remote_regions: fromCsv(nextDraft.remoteRegionsCsv),
            radius_km: Number(nextDraft.radiusKm || 25),
            max_results: 42
          })
        } else {
          setSearchResult(null)
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Failed to load profile defaults')
      } finally {
        setLoading(false)
      }
    }

    void run()
  }, [authLoading, isGuest, hydrateProfileDraft, runSearchWithDraft])

  const remoteRegions = useMemo(() => fromCsv(profileDraft.remoteRegionsCsv), [profileDraft.remoteRegionsCsv])
  const groupedResults = useMemo(() => {
    if (!searchResult) return []

    return SOURCE_BUCKET_ORDER.map((bucket) => ({
      bucket,
      items: searchResult.opportunities.filter((item) => item.source_bucket === bucket)
    })).filter((group) => group.items.length > 0)
  }, [searchResult])
  const hasSavedOpportunityProfile = useMemo(
    () =>
      isOpportunityProfileConfigured({
        profession: profileDraft.profession,
        skillsCsv: profileDraft.skillsCsv,
        talentsCsv: profileDraft.talentsCsv
      }),
    [profileDraft.profession, profileDraft.skillsCsv, profileDraft.talentsCsv]
  )
  const hasResumeOnFile = useMemo(
    () => hasResumeUploaded(profileDraft),
    [profileDraft.resumeSummary, profileDraft.resumeText]
  )

  useEffect(() => {
    setNotes(readStoredNotes())
  }, [])

  const persistNotes = useCallback((next: OpportunityNotes) => {
    setNotes(next)
    try {
      window.localStorage.setItem(OPPORTUNITY_NOTES_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage write failures; in-memory state still updates.
    }
  }, [])

  const startAddNote = useCallback((id: string) => {
    setEditingNoteId(id)
    setNoteDraft('')
  }, [])

  const startEditNote = useCallback((id: string, existing: string) => {
    setEditingNoteId(id)
    setNoteDraft(existing)
  }, [])

  const cancelNote = useCallback(() => {
    setEditingNoteId(null)
    setNoteDraft('')
  }, [])

  const saveNote = useCallback((id: string) => {
    const text = noteDraft.trim()
    setEditingNoteId(null)
    setNoteDraft('')
    if (!text) return
    persistNotes({ ...notes, [id]: text })
  }, [noteDraft, notes, persistNotes])

  const deleteNote = useCallback((id: string) => {
    const next = { ...notes }
    delete next[id]
    persistNotes(next)
    setEditingNoteId((current) => (current === id ? null : current))
  }, [notes, persistNotes])

  const filteredGroupedResults = useMemo(() => {
    if (!notesOnly) return groupedResults
    const hasAnyNote = groupedResults.some((group) =>
      group.items.some((item) => Boolean(notes[item.id]))
    )
    if (hasAnyNote) return groupedResults
    return groupedResults
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => Boolean(notes[item.id]))
      }))
      .filter((group) => group.items.length > 0)
  }, [groupedResults, notesOnly, notes])
  const hasAnyFilteredResult = useMemo(
    () => filteredGroupedResults.reduce((count, group) => count + group.items.length, 0) > 0,
    [filteredGroupedResults]
  )

  if (authLoading || loading) {
    return <FinanceLoader />
  }

  return (
    <div className="space-y-5">
      {isGuest ? (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Guest mode cannot fetch live opportunities. Sign up to unlock saved filters and job matches.
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-[1.25rem] border border-cyan-500/20 bg-white/90 shadow-[0_4px_20px_rgba(0,0,0,0.05)] dark:bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.14),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.14),transparent_30%),linear-gradient(180deg,rgba(2,6,23,0.92),rgba(2,6,23,0.76))] px-4 py-3 dark:shadow-[0_14px_44px_rgba(2,6,23,0.38)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {hasSavedOpportunityProfile ? (
              <>
                <Badge className="border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                  {profileDraft.profession || 'Your role'}
                </Badge>
                {[profileDraft.city, profileDraft.stateRegion, profileDraft.country].filter(Boolean).join(', ') ? (
                  <Badge className="border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                    {[profileDraft.city, profileDraft.stateRegion, profileDraft.country].filter(Boolean).join(', ')}
                  </Badge>
                ) : (
                  <Badge className="border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">Remote-first</Badge>
                )}
                <Badge className="border-slate-200 bg-slate-100 text-slate-700 capitalize dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                  {profileDraft.preferredMode}
                </Badge>
              </>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Add your role + skills in <span className="font-medium text-slate-900 dark:text-slate-100">Profile details</span>.
              </p>
            )}
            <Badge
              className={cn(
                'border text-xs',
                hasResumeOnFile
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-100'
              )}
            >
              {hasResumeOnFile ? 'Resume on file' : 'Resume recommended'}
            </Badge>
          </div>

          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowIntro((prev) => !prev)}
              className="h-8 rounded-full border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {showIntro ? 'Hide' : 'How it works'}
              {showIntro ? <ChevronUp className="ml-1.5 h-3.5 w-3.5" /> : <ChevronDown className="ml-1.5 h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              onClick={() => router.push('/dashboard/profile')}
              className="h-8 rounded-full border border-cyan-400/60 bg-cyan-400 px-3 text-xs font-semibold text-slate-950 hover:bg-cyan-300 dark:border-cyan-300/60 dark:bg-cyan-300 dark:hover:bg-cyan-200"
            >
              <PencilLine className="mr-1.5 h-3.5 w-3.5" />
              Profile details
            </Button>
          </div>
        </div>

        {showIntro ? (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-800/80 dark:bg-slate-950/55 dark:text-slate-300">
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">How it works</p>
              <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600 dark:text-slate-300">
                <li>
                  We prioritize <span className="font-semibold text-slate-900 dark:text-slate-100">hidden + direct</span> sources (career pages, communities, niche boards),
                  then place broad boards lower.
                </li>
                <li>
                  Your saved Profile details power matching: role + skills + location + work mode.
                </li>
                <li>
                  Upload a resume here to extract skills, profession, location, and a short AI summary without leaving this page.
                </li>
                <li>
                  Status:{" "}
                  <span className={hasSavedOpportunityProfile ? 'font-medium text-emerald-600 dark:text-emerald-200' : 'font-medium text-amber-600 dark:text-amber-200'}>
                    {hasSavedOpportunityProfile ? 'Profile saved' : 'Profile needed'}
                  </span>
                  {' '}| Resume:{" "}
                  <span className={hasResumeOnFile ? 'font-medium text-emerald-600 dark:text-emerald-200' : 'font-medium text-amber-600 dark:text-amber-200'}>
                    {hasResumeOnFile ? 'Uploaded' : 'Not uploaded'}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        ) : null}

        {hasResumeOnFile && profileDraft.resumeSummary ? (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800/80 dark:bg-slate-950/55">
            <p className="text-[10px] uppercase tracking-[0.22em] text-slate-500">Resume Summary</p>
            <p className="mt-2 text-sm leading-6 text-slate-700 dark:text-slate-300">{profileDraft.resumeSummary}</p>
          </div>
        ) : null}
      </section>

      <ResumeUpload
        onProfileApplied={handleResumeApplied}
        hasExistingResume={hasResumeOnFile}
        existingSummary={profileDraft.resumeSummary}
        isGuest={isGuest}
      />

      <section className="rounded-[1.25rem] border border-slate-200/80 bg-white/90 px-3 py-3 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-cyan-500/20 dark:bg-slate-950/60 dark:shadow-[0_12px_34px_rgba(2,6,23,0.3)]">
        <div className="flex flex-col gap-2.5 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <Input
              id="query"
              value={filters.query}
              onChange={(event) => updateFilters((prev) => ({ ...prev, query: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void runSearch()
                }
              }}
              className="h-9 rounded-full border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950/80 dark:text-slate-100 dark:placeholder:text-slate-500"
              placeholder="Search role, skill, internship, company, or hiring phrase"
            />
          </div>
          <Button
            type="button"
            onClick={() => void runSearch()}
            disabled={searching || isGuest || !hasSavedOpportunityProfile}
            className="h-9 rounded-full border border-cyan-400/60 bg-cyan-400 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-300 dark:border-cyan-300/60 dark:bg-cyan-300 dark:hover:bg-cyan-200"
          >
            {searching ? 'Searching...' : 'Search listings'}
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {hasSavedOpportunityProfile ? (
            <div className="flex min-h-8 flex-wrap items-center gap-2">
              {remoteRegions.slice(0, 3).map((region) => (
                <Badge key={region} className="border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  {region}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="min-h-8" aria-hidden />
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowFilters((prev) => !prev)}
            className="h-8 shrink-0 rounded-full border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Filter className="mr-1.5 h-3.5 w-3.5" />
            Filters
            {showFilters ? <ChevronUp className="ml-1.5 h-3.5 w-3.5" /> : <ChevronDown className="ml-1.5 h-3.5 w-3.5" />}
          </Button>
        </div>
        {!hasSavedOpportunityProfile ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Add your opportunity details in Profile before searching so results stay personalized.
          </p>
        ) : null}

        {showFilters ? (
          <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800/80 dark:bg-slate-950/50 xl:grid-cols-[1.4fr_1fr]">
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <Filter className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-300" />
                  Search mode
                </div>
                <div className="flex flex-wrap gap-2">
                  {MODE_OPTIONS.map((option) => (
                    <ToggleButton
                      key={option.value}
                      active={filters.mode === option.value}
                      label={option.label}
                      icon={option.icon}
                      onClick={() => updateFilters((prev) => ({ ...prev, mode: option.value }))}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <GraduationCap className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-300" />
                  Opportunity type
                </div>
                <div className="flex flex-wrap gap-2">
                  <ToggleButton
                    active={filters.includeInternships}
                    label="Internships"
                    onClick={() =>
                      updateFilters((prev) => ({ ...prev, includeInternships: !prev.includeInternships }))
                    }
                  />
                  <ToggleButton
                    active={filters.includePartTime}
                    label="Part-time"
                    onClick={() =>
                      updateFilters((prev) => ({ ...prev, includePartTime: !prev.includePartTime }))
                    }
                  />
                  <ToggleButton
                    active={filters.includeFreelance}
                    label="Freelance"
                    onClick={() =>
                      updateFilters((prev) => ({ ...prev, includeFreelance: !prev.includeFreelance }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-950/55">
                <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Search radius</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RADIUS_OPTIONS.map((radius) => (
                    <ToggleButton
                      key={radius}
                      active={filters.radiusKm === radius}
                      label={`${radius} km`}
                      onClick={() => updateFilters((prev) => ({ ...prev, radiusKm: radius }))}
                    />
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800/80 dark:bg-slate-950/55">
                <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">Result volume</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RESULT_OPTIONS.map((count) => (
                    <ToggleButton
                      key={count}
                      active={filters.maxResults === count}
                      label={`${count} listings`}
                      onClick={() => updateFilters((prev) => ({ ...prev, maxResults: count }))}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-[1.25rem] border border-slate-200/80 bg-white/90 shadow-[0_4px_20px_rgba(0,0,0,0.04)] dark:border-cyan-500/20 dark:bg-slate-950/60 dark:shadow-[0_12px_34px_rgba(2,6,23,0.3)]">
        <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800/70 sm:px-5 sm:py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400">Results</p>
              <div className="mt-1 flex items-center gap-2">
                <h3 className="text-lg font-semibold text-slate-900 sm:text-xl dark:text-slate-100">
                  {searchResult ? `${searchResult.opportunities.length} matched listings` : 'No search run yet'}
                </h3>
                {searching ? <Loader2 className="h-4 w-4 animate-spin text-cyan-500 dark:text-cyan-300" /> : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <input
                  id="notes-only"
                  type="checkbox"
                  checked={notesOnly}
                  onChange={(event) => setNotesOnly(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-cyan-500 focus:ring-cyan-400 dark:border-slate-600"
                />
                <Label htmlFor="notes-only" className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  With notes only
                </Label>
              </div>
              {searchResult ? (
                <Badge className="shrink-0 border-slate-200 bg-slate-100 text-slate-700 capitalize dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                  Mode: {searchResult.filters_applied.mode}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
        {!searchResult ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40 sm:p-10">
            <p className="text-base font-medium text-slate-800 dark:text-slate-200">
              {hasSavedOpportunityProfile
                ? 'Search across direct listings and community hiring posts'
                : 'Finish your opportunity profile to unlock personalized discovery'}
            </p>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {hasSavedOpportunityProfile
                ? 'We prioritize company career pages, niche platforms, social hiring posts, and community leads, then keep popular boards lower in the list.'
                : 'Use Profile details once, then this page stays focused on hidden and useful opportunities.'}
            </p>
          </div>
        ) : !hasAnyFilteredResult ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40 sm:p-10">
            <p className="text-base font-medium text-slate-800 dark:text-slate-200">
              {notesOnly ? 'No opportunities with notes yet' : 'No strong listings matched these filters'}
            </p>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {notesOnly
                ? 'Add a note to an opportunity to see it here.'
                : 'Try switching mode, broadening skills, or using a shorter search phrase.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredGroupedResults.map((group) => (
              <div key={group.bucket} className="space-y-4">
                <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800/70 dark:bg-slate-950/40 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{group.items.length} listings</p>
                    <h4 className="mt-1 text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">{SOURCE_BUCKET_LABELS[group.bucket].title}</h4>
                  </div>
                  <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">{SOURCE_BUCKET_LABELS[group.bucket].description}</p>
                </div>

                <div className="grid gap-4">
                  {group.items.map((item) => {
                    const aiMatch = getAiMatchMeta(item.score)

                    return (
                      <article
                        key={item.id}
                        className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 transition hover:border-cyan-400/40 hover:shadow-[0_12px_32px_rgba(14,165,233,0.08)] dark:border-slate-800/90 dark:bg-[linear-gradient(180deg,rgba(15,23,42,0.94),rgba(2,6,23,0.92))] dark:hover:border-cyan-400/40 dark:hover:shadow-[0_14px_40px_rgba(14,165,233,0.1)]"
                      >
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.07),transparent_30%)] opacity-0 transition group-hover:opacity-100" />
                        <div className="relative">
                          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                            <div className="max-w-3xl">
                              <div className="flex flex-wrap gap-2">
                                <Badge className="border-cyan-500/30 bg-cyan-500/10 text-cyan-800 dark:text-cyan-100">
                                  {item.source_site}
                                </Badge>
                                <Badge className={cn('capitalize', aiMatch.badgeClass)}>
                                  AI Match: {aiMatch.label}
                                </Badge>
                                <Badge className="border-slate-200 bg-slate-100 text-slate-700 capitalize dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                                  {item.listing_quality}
                                </Badge>
                                {item.posted_date ? (
                                  <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100 flex items-center gap-1 font-medium">
                                    <Clock className="h-3 w-3" />
                                    {item.posted_date}
                                  </Badge>
                                ) : null}
                                {item.near_user_location ? (
                                  <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100">
                                    Nearby match
                                  </Badge>
                                ) : null}
                                {item.remote_friendly ? (
                                  <Badge className="border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-100">
                                    Remote-friendly
                                  </Badge>
                                ) : null}
                              </div>

                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-3 inline-flex items-start gap-2 text-xl font-semibold text-slate-900 transition hover:text-cyan-600 dark:text-slate-50 dark:hover:text-cyan-200"
                              >
                                <span>{item.title}</span>
                                <ExternalLink className="mt-1 h-4 w-4 shrink-0" />
                              </a>

                              <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-600 dark:text-slate-300">
                                {item.company ? (
                                  <span className="inline-flex items-center gap-2">
                                    <Building2 className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                                    {item.company}
                                  </span>
                                ) : null}
                                <span className="inline-flex items-center gap-2">
                                  <MapPin className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                                  {item.location}
                                </span>
                                <span className="inline-flex items-center gap-2">
                                  <Briefcase className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
                                  {item.work_mode} / {item.opportunity_type}
                                </span>
                              </div>
                            </div>

                            <div className="text-left md:text-right">
                              <div className="text-xs uppercase tracking-[0.22em] text-slate-500">AI Match</div>
                              <div className={cn('mt-1 text-2xl font-semibold', aiMatch.scoreClass)}>
                                {Math.round(item.score)}
                              </div>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                {hasResumeOnFile ? 'Resume + profile relevance' : 'Profile-based relevance'}
                              </p>
                            </div>
                          </div>

                          <p className="mt-4 text-sm leading-6 text-slate-600 dark:text-slate-300">
                            {item.snippet || 'Open the listing for full details.'}
                          </p>

                          <div className="mt-4 flex flex-wrap gap-2">
                            {item.matched_skills.map((skill) => (
                              <Badge key={skill} className="border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-100">
                                {skill}
                              </Badge>
                            ))}
                          </div>

                          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">{item.match_reasons.join(' | ')}</p>

                          <div className="mt-5">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 text-sm font-medium text-cyan-600 transition hover:text-cyan-700 dark:text-cyan-200 dark:hover:text-cyan-100"
                            >
                              Open listing
                              <ArrowRight className="h-4 w-4" />
                            </a>
                          </div>

                          <div className="mt-5 border-t border-slate-200/80 pt-4 dark:border-slate-800/80">
                            {editingNoteId === item.id ? (
                              <div className="space-y-2">
                                <textarea
                                  value={noteDraft}
                                  onChange={(event) => setNoteDraft(event.target.value)}
                                  rows={3}
                                  aria-label="Opportunity note"
                                  placeholder="Add a private note about this opportunity"
                                  className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500"
                                />
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    onClick={() => saveNote(item.id)}
                                    className="h-8 rounded-full border border-cyan-400/60 bg-cyan-400 px-3 text-xs font-semibold text-slate-950 hover:bg-cyan-300 dark:border-cyan-300/60 dark:bg-cyan-300 dark:hover:bg-cyan-200"
                                  >
                                    Save note
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={cancelNote}
                                    className="h-8 rounded-full border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : notes[item.id] ? (
                              <div className="space-y-2">
                                <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
                                  {notes[item.id]}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => startEditNote(item.id, notes[item.id])}
                                    className="h-8 rounded-full border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
                                  >
                                    Edit note
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => deleteNote(item.id)}
                                    className="h-8 rounded-full border-rose-200 bg-white px-3 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900/70 dark:text-rose-200 dark:hover:bg-rose-500/10"
                                  >
                                    Delete note
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => startAddNote(item.id)}
                                className="h-8 rounded-full border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
                              >
                                Add note
                              </Button>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </section>
    </div>
  )
}

import { create } from 'zustand'
import type { StorageProvider } from '../storage/types'
import type { TopicStatus, TopicSummary } from '../domain/types'
import type { ReviewRating } from '../domain/sm2'

interface StudyState {
  topics: TopicSummary[]
  status: TopicStatus | 'todos'
  categoria: string
  tag: string
  searchQuery: string
  dueReviews: TopicSummary[]
  inProgressTopics: TopicSummary[]
  completedTodayCount: number
  dailyReviewGoal: number
  busy: boolean
  loadWorkspace(workspace?: string): Promise<void>
  setFilters(filters: Partial<Pick<StudyState, 'status'|'categoria'|'tag'|'searchQuery'>>): void
  loadTodayDashboard(workspace?: string): Promise<void>
  submitTopicReview(topicPath: string, rating: ReviewRating, workspace?: string): Promise<boolean>
  rebuildIndex(workspace?: string): Promise<void>
}

export function makeStudyStore(provider: StorageProvider) {
  return create<StudyState>((set, get) => ({
    topics: [],
    status: 'todos',
    categoria: '',
    tag: '',
    searchQuery: '',
    dueReviews: [],
    inProgressTopics: [],
    completedTodayCount: 0,
    dailyReviewGoal: 5,
    busy: false,
    setFilters: filters => set(state => ({ ...state, ...filters })),
    async loadWorkspace(workspace) {
      set({ busy: true })
      try {
        const topics = get().searchQuery
          ? await provider.searchTopics?.(get().searchQuery, workspace) ?? []
          : await provider.listIndexedTopics?.(workspace) ?? []
        set({ topics })
      } finally { set({ busy: false }) }
    },
    async loadTodayDashboard(workspace) {
      set({ busy: true })
      try {
        const today = new Date().toISOString().slice(0, 10)
        const dashboard = await provider.getTodayDashboard?.(today, workspace)
        if (dashboard) set({
          dueReviews: dashboard.dueReviews,
          inProgressTopics: dashboard.inProgressTopics,
          completedTodayCount: dashboard.completedTodayCount,
          dailyReviewGoal: dashboard.dailyReviewGoal,
        })
      } finally { set({ busy: false }) }
    },
    async submitTopicReview(topicPath, rating, workspace) {
      if (!provider.recordReview) return false
      await provider.recordReview(topicPath, rating, workspace)
      await get().loadTodayDashboard(workspace)
      return true
    },
    async rebuildIndex(workspace) {
      set({ busy: true })
      try { await provider.rebuildIndex?.(workspace); await get().loadWorkspace(workspace) }
      finally { set({ busy: false }) }
    },
  }))
}

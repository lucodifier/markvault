import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { ContentMatch, DocumentSnapshot, FileEntry, StorageProvider, WorkspaceChangedEvent, WorkspaceConfig, WorkspaceSession } from './types'
export class LocalFilesystemProvider implements StorageProvider {
  private call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!isTauri()) return Promise.reject(new Error('Abra o aplicativo desktop com npm run app para acessar suas pastas.'))
    return invoke<T>(command, args)
  }
  openWorkspace = () => this.call<WorkspaceSession | null>('open_workspace')
  removeWorkspace = (workspace: string) => this.call<WorkspaceSession>('remove_workspace', { workspace })
  restoreWorkspace = () => isTauri() ? this.call<WorkspaceSession | null>('restore_workspace') : Promise.resolve(null)
  consumeExternalOpen = () => isTauri() ? this.call<WorkspaceSession | null>('consume_external_open') : Promise.resolve(null)
  getWorkspaceConfig = (workspace?: string) => this.call<WorkspaceConfig>('get_workspace_config', { workspace })
  saveWorkspaceConfig = (config: WorkspaceConfig, workspace?: string) => this.call<WorkspaceConfig>('save_workspace_config', { config, workspace })
  listFiles = (workspace?: string) => this.call<FileEntry[]>('list_files', { workspace })
  searchContent = (query: string) => this.call<ContentMatch[]>('search_content', { query })
  readFile = (path: string, workspace?: string) => this.call<DocumentSnapshot>('read_file', { path, workspace })
  writeFile = (path: string, content: string, expectedRevision: string, workspace?: string) => this.call<DocumentSnapshot>('write_file', { path, content, expectedRevision, workspace })
  createFile = (path: string, content = '', workspace?: string) => this.call<void>('create_file', { path, content, workspace })
  createDirectory = (path: string, workspace?: string) => this.call<void>('create_directory', { path, workspace })
  renameFile = (path: string, destination: string, workspace?: string) => this.call<void>('rename_file', { path, destination, workspace })
  moveEntry = (path: string, workspace: string, destination: string, destinationWorkspace: string) => this.call<void>('move_entry', { path, workspace, destination, destinationWorkspace })
  deleteFile = (path: string, workspace?: string) => this.call<void>('delete_file', { path, workspace })
  readAsset = (path: string, workspace?: string) => this.call<string>('read_asset', { path, workspace })
  saveImage = (directory: string, name: string, dataBase64: string, workspace?: string) => this.call<string>('save_image', { directory, name, dataBase64, workspace })
  openExternal = (url: string) => this.call<void>('open_external', { url })
  openInExplorer = (path: string, workspace?: string) => this.call<void>('open_in_explorer', { path, workspace })
  openAttachment = (path: string, workspace?: string) => this.call<void>('open_attachment', { path, workspace })
  rebuildIndex = (workspace?: string) => this.call<{ indexedCount: number; durationMs: number }>('rebuild_index', { workspace })
  listIndexedTopics = (workspace?: string) => this.call<import('../domain/types').TopicSummary[]>('list_indexed_topics', { workspace })
  searchTopics = (query: string, workspace?: string) => this.call<import('../domain/types').TopicSummary[]>('search_topics', { query, workspace })
  getTodayDashboard = (todayIso: string, workspace?: string) => this.call<{ dueReviews: import('../domain/types').TopicSummary[]; inProgressTopics: import('../domain/types').TopicSummary[]; completedTodayCount: number; dailyReviewGoal: number }>('get_today_dashboard', { todayIso, workspace })
  recordReview = (topicPath: string, rating: 'errei'|'dificil'|'bom'|'facil', workspace?: string) => this.call<{ nextReview: import('../domain/types').ReviewMetadata }>('record_review', { topicPath, rating, workspace })
  getConsistencyHeatmap = (days: number, workspace?: string) => this.call<Array<{ activityDate: string; reviewsCount: number; editsCount: number; studyMinutes: number }>>('get_consistency_heatmap', { days, workspace })
  async watchChanges(callback: (workspace?: string) => void) {
    if (!isTauri()) return () => {}
    return listen<WorkspaceChangedEvent | string | undefined>('senecal:workspace-changed', event => {
      const payload = event.payload
      if (typeof payload === 'string') callback(payload)
      else if (payload && typeof payload === 'object') callback(payload.workspacePath)
      else callback(undefined)
    })
  }
}
export const storage = new LocalFilesystemProvider()

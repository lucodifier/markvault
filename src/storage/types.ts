export interface FileEntry { path: string; name: string; directory: boolean; children: FileEntry[] }
export interface Workspace { name: string; path: string }
export type StudyWorkspace = Workspace
export interface WorkspaceConfig {
  version: number
  dailyReviewGoal: number
  dailyStudyMinutesGoal: number
  defaultCategory: string
  autoSyncChecklistProgress: boolean
}
export interface WorkspaceChangedEvent { workspacePath: string; changedPaths: string[] }
export interface InitialFile { workspacePath: string; path: string }
export interface WorkspaceSession { workspaces: Workspace[]; activePath?: string; initialFile?: InitialFile }
export interface DocumentSnapshot { content: string; revision: string }
export interface ContentMatch { workspacePath?: string; workspaceName?: string; path: string; name: string; line: number; text: string }
export interface DailyActivityPoint { activityDate: string; reviewsCount: number; editsCount: number; studyMinutes: number }
export interface StorageProvider {
  openWorkspace(): Promise<WorkspaceSession | null>
  removeWorkspace?(workspace: string): Promise<WorkspaceSession>
  restoreWorkspace(): Promise<WorkspaceSession | null>
  consumeExternalOpen?(): Promise<WorkspaceSession | null>
  getWorkspaceConfig?(workspace?: string): Promise<WorkspaceConfig>
  saveWorkspaceConfig?(config: WorkspaceConfig, workspace?: string): Promise<WorkspaceConfig>
  listFiles(workspace?: string): Promise<FileEntry[]>
  searchContent(query: string): Promise<ContentMatch[]>
  readFile(path: string, workspace?: string): Promise<DocumentSnapshot>
  writeFile(path: string, content: string, expectedRevision: string, workspace?: string): Promise<DocumentSnapshot>
  createFile(path: string, content?: string, workspace?: string): Promise<void>
  createDirectory(path: string, workspace?: string): Promise<void>
  renameFile(path: string, destination: string, workspace?: string): Promise<void>
  moveEntry?(path: string, workspace: string, destination: string, destinationWorkspace: string): Promise<void>
  deleteFile(path: string, workspace?: string): Promise<void>
  watchChanges(callback: (workspace?: string) => void): Promise<() => void>
  readAsset(path: string, workspace?: string): Promise<string>
  saveImage?(directory: string, name: string, dataBase64: string, workspace?: string): Promise<string>
  openExternal(url: string): Promise<void>
  openInExplorer?(path: string, workspace?: string): Promise<void>
  openAttachment(path: string, workspace?: string): Promise<void>
  rebuildIndex?(workspace?: string): Promise<{ indexedCount: number; durationMs: number }>
  listIndexedTopics?(workspace?: string): Promise<import('../domain/types').TopicSummary[]>
  searchTopics?(query: string, workspace?: string): Promise<import('../domain/types').TopicSummary[]>
  getTodayDashboard?(todayIso: string, workspace?: string): Promise<{ dueReviews: import('../domain/types').TopicSummary[]; inProgressTopics: import('../domain/types').TopicSummary[]; completedTodayCount: number; dailyReviewGoal: number }>
  recordReview?(topicPath: string, rating: 'errei'|'dificil'|'bom'|'facil', workspace?: string): Promise<{ nextReview: import('../domain/types').ReviewMetadata }>
  getConsistencyHeatmap?(days: number, workspace?: string): Promise<Array<{ activityDate: string; reviewsCount: number; editsCount: number; studyMinutes: number }>>
}
export type StudyStorageProvider = StorageProvider
export const isMarkdown = (path: string) => /\.md$/i.test(path)
export const isImageFile = (path: string) => /\.(png|jpe?g|gif|webp|avif)$/i.test(path)
export function resolveRelative(document: string, target: string): string | null {
  if (/^[a-z][a-z\d+.-]*:|^[/\\]/i.test(target)) return null
  const parts = document.split('/').slice(0, -1)
  let decoded: string
  try { decoded = decodeURIComponent(target.split(/[?#]/)[0]) } catch { return null }
  for (const part of decoded.replaceAll('\\', '/').split('/')) {
    if (part === '..') { if (!parts.length) return null; parts.pop() }
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/') || null
}

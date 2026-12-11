mod storage;
mod frontmatter;
mod db;
mod indexer;
use base64::Engine;
use notify::{RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf}, sync::Mutex};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use storage::{check_not_link, Entry, LocalFilesystemProvider, Result, Snapshot};
const MAX_MATCHES: usize = 200;

struct Vault {
    id: String,
    name: String,
    provider: LocalFilesystemProvider,
    _watcher: notify::RecommendedWatcher,
    ephemeral: bool,
}
#[derive(Default)]
struct InnerState {
    vaults: Vec<Vault>,
    active_workspace: Option<String>,
    pending_open: Option<PathBuf>,
}
#[derive(Default)]
struct AppState(Mutex<InnerState>);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Workspace {
    name: String,
    path: String,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InitialFile {
    workspace_path: String,
    path: String,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceSession {
    workspaces: Vec<Workspace>,
    #[serde(skip_serializing_if = "Option::is_none")]
    active_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    initial_file: Option<InitialFile>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ContentMatch {
    workspace_path: String,
    workspace_name: String,
    path: String,
    name: String,
    line: usize,
    text: String,
}
#[derive(Default, Deserialize, Serialize)]
struct SavedWorkspaces {
    folders: Vec<String>,
    active: Option<String>,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceConfig {
    pub version: u32,
    pub daily_review_goal: u32,
    pub daily_study_minutes_goal: u32,
    pub default_category: String,
    pub auto_sync_checklist_progress: bool,
}
impl Default for WorkspaceConfig {
    fn default() -> Self {
        Self {
            version: 1,
            daily_review_goal: 5,
            daily_study_minutes_goal: 45,
            default_category: "Geral".into(),
            auto_sync_checklist_progress: true,
        }
    }
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceChangedPayload {
    workspace_path: String,
    changed_paths: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TopicSummary {
    path: String,
    id: String,
    titulo: String,
    categoria: String,
    tags: Vec<String>,
    status: String,
    progresso: i64,
    proxima_revisao: Option<String>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TodayDashboard {
    due_reviews: Vec<TopicSummary>,
    in_progress_topics: Vec<TopicSummary>,
    completed_today_count: i64,
    daily_review_goal: i64,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DailyActivityPoint {
    activity_date: String,
    reviews_count: i64,
    edits_count: i64,
    study_minutes: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReviewResult {
    next_review: frontmatter::ReviewMetadata,
}

fn studyapp_config_path(root: &Path) -> PathBuf {
    root.join(".studyapp").join("config.json")
}
fn ensure_studyapp_config(root: &Path) -> Result<WorkspaceConfig> {
    let dir = root.join(".studyapp");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let path = studyapp_config_path(root);
    if path.exists() {
        let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        return serde_json::from_str::<WorkspaceConfig>(&text).map_err(|e| e.to_string());
    }
    let config = WorkspaceConfig::default();
    write_studyapp_config(root, &config)?;
    Ok(config)
}
fn write_studyapp_config(root: &Path, config: &WorkspaceConfig) -> Result<()> {
    let dir = root.join(".studyapp");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let path = studyapp_config_path(root);
    let serialized = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    let mut temp = tempfile::Builder::new().prefix(".senecal-").tempfile_in(&dir).map_err(|e| e.to_string())?;
    temp.write_all(serialized.as_bytes()).map_err(|e| e.to_string())?;
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    temp.persist(&path).map_err(|e| e.to_string())?;
    Ok(())
}
fn is_ignored_watch_path(root: &Path, path: &Path) -> bool {
    let Ok(rel) = path.strip_prefix(root) else { return false };
    rel.components().any(|c| {
        let s = c.as_os_str().to_string_lossy();
        s == ".studyapp" || s == ".git" || s == "node_modules" || s.starts_with(".senecal-")
    })
}

// `canonicalize` yields extended-length paths (`\\?\C:\...`); users copy this path into
// terminals, Explorer and chat prompts, so expose the plain Windows form instead.
fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") { return format!(r"\\{rest}") }
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}
fn extract_launch_path<I, S>(args: I) -> Option<PathBuf>
where I: IntoIterator<Item = S>, S: AsRef<str> {
    args.into_iter().skip(1).find_map(|raw| {
        let trimmed = raw.as_ref().trim();
        if trimmed.is_empty() || trimmed.starts_with('-') { None } else { Some(PathBuf::from(trimmed)) }
    })
}
enum LaunchTarget {
    Folder(PathBuf),
    WorkspaceFile { root: PathBuf, relative: String },
    StandaloneFile { parent: PathBuf, name: String },
}

fn resolve_launch_target(target: &Path, preferred_roots: &[PathBuf]) -> Result<LaunchTarget> {
    let meta = fs::symlink_metadata(target).map_err(|e| e.to_string())?;
    check_not_link(&meta)?;
    let canonical = target.canonicalize().map_err(|e| e.to_string())?;
    if canonical.is_dir() {
        return Ok(LaunchTarget::Folder(canonical));
    }
    if canonical.is_file() {
        let ext = canonical.extension().unwrap_or_default().to_string_lossy().to_lowercase();
        if ext != "md" {
            return Err("Somente documentos .md podem ser abertos no Senecal.".into());
        }
        // Prefer the deepest already-open ancestor workspace containing this file.
        let mut best: Option<(usize, PathBuf, String)> = None;
        for root in preferred_roots {
            if let Ok(provider) = LocalFilesystemProvider::new(root) {
                if let Ok(rel) = canonical.strip_prefix(&provider.root) {
                    let relative = rel.to_string_lossy().replace('\\', "/");
                    if !relative.is_empty() && provider.resolve(&relative, true).is_ok() {
                        let depth = provider.root.components().count();
                        if best.as_ref().map(|(d, _, _)| depth > *d).unwrap_or(true) {
                            best = Some((depth, provider.root, relative));
                        }
                    }
                }
            }
        }
        if let Some((_, root, relative)) = best {
            return Ok(LaunchTarget::WorkspaceFile { root, relative });
        }
        let parent = canonical.parent().ok_or("Não foi possível determinar a pasta do arquivo.")?.to_path_buf();
        let name = canonical.file_name().ok_or("Nome de arquivo inválido.")?.to_string_lossy().into_owned();
        let provider = LocalFilesystemProvider::new(&parent)?;
        provider.resolve(&name, true)?;
        return Ok(LaunchTarget::StandaloneFile { parent: provider.root, name });
    }
    Err("Caminho selecionado não é uma pasta nem um documento .md.".into())
}
fn workspaces_file(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("workspaces.json"))
}
fn legacy_settings(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("workspace.json"))
}
fn load_saved_workspaces(app: &tauri::AppHandle) -> SavedWorkspaces {
    if let Ok(file) = workspaces_file(app) {
        if file.exists() {
            if let Ok(text) = fs::read_to_string(&file) {
                if let Ok(saved) = serde_json::from_str::<SavedWorkspaces>(&text) {
                    return saved;
                }
            }
        }
    }
    if let Ok(legacy) = legacy_settings(app) {
        if legacy.exists() {
            if let Ok(text) = fs::read_to_string(&legacy) {
                if let Ok(path) = serde_json::from_str::<String>(&text) {
                    return SavedWorkspaces { folders: vec![path.clone()], active: Some(path) };
                }
            }
        }
    }
    SavedWorkspaces::default()
}
fn persist_workspaces(app: &tauri::AppHandle, state: &InnerState) {
    let saved = SavedWorkspaces {
        folders: state.vaults.iter().filter(|v| !v.ephemeral).map(|v| v.id.clone()).collect(),
        active: state.active_workspace.clone(),
    };
    if let Ok(file) = workspaces_file(app) {
        if let Some(parent) = file.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(serialized) = serde_json::to_string(&saved) {
            if let Err(error) = fs::write(file, serialized) {
                let _ = app.emit("workspace-watch-error", format!("A pasta foi aberta, mas não será lembrada: {error}"));
            }
        }
    }
}
fn snapshot_session(guard: &InnerState, initial_file: Option<InitialFile>) -> WorkspaceSession {
    let persistent_workspaces: Vec<Workspace> = guard.vaults.iter()
        .filter(|v| !v.ephemeral)
        .map(|v| Workspace { name: v.name.clone(), path: v.id.clone() })
        .collect();
    let active_path = guard.active_workspace.clone().or_else(|| persistent_workspaces.first().map(|v| v.path.clone()));
    WorkspaceSession {
        workspaces: persistent_workspaces,
        active_path,
        initial_file,
    }
}
fn attach_vault(app: &tauri::AppHandle, guard: &mut InnerState, path: &Path, ephemeral: bool) -> Result<String> {
    let provider = LocalFilesystemProvider::new(path)?;
    let root = provider.root.clone();
    if !ephemeral {
        ensure_studyapp_config(&root)?;
    }
    let id = display_path(&root);
    if let Some(existing) = guard.vaults.iter_mut().find(|v| v.provider.root == root) {
        if !ephemeral {
            existing.ephemeral = false;
        }
        guard.active_workspace = Some(id.clone());
        return Ok(id);
    }
    let name: String = root.file_name().unwrap_or(root.as_os_str()).to_string_lossy().into();
    let handle = app.clone();
    let emit_id = id.clone();
    let watch_root = root.clone();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        match event {
            Ok(event) if !matches!(event.kind, notify::EventKind::Access(_)) => {
                let changed_paths: Vec<String> = event.paths.iter()
                    .filter(|p| !is_ignored_watch_path(&watch_root, p))
                    .filter_map(|p| p.strip_prefix(&watch_root).ok())
                    .map(|p| p.to_string_lossy().replace('\\', "/"))
                    .filter(|p| !p.is_empty())
                    .collect();
                if !changed_paths.is_empty() {
                    let _ = handle.emit("senecal:workspace-changed", WorkspaceChangedPayload {
                        workspace_path: emit_id.clone(),
                        changed_paths,
                    });
                }
            }
            Err(error) => { let _ = handle.emit("workspace-watch-error", error.to_string()); }
            _ => {}
        }
    }).map_err(|e| e.to_string())?;
    watcher.watch(&root, RecursiveMode::Recursive).map_err(|e| e.to_string())?;
    guard.vaults.push(Vault { id: id.clone(), name, provider, _watcher: watcher, ephemeral });
    guard.active_workspace = Some(id.clone());
    Ok(id)
}
fn with_workspace<T>(state: &AppState, workspace: Option<&str>, f: impl FnOnce(&LocalFilesystemProvider) -> Result<T>) -> Result<T> {
    let guard = state.0.lock().map_err(|e| e.to_string())?;
    let vault = match workspace {
        Some(id) => guard.vaults.iter().find(|v| v.id == id),
        None => guard.active_workspace.as_deref()
            .and_then(|id| guard.vaults.iter().find(|v| v.id == id))
            .or_else(|| guard.vaults.iter().find(|v| !v.ephemeral))
            .or_else(|| guard.vaults.first()),
    }.ok_or("Abra uma pasta primeiro.")?;
    f(&vault.provider)
}

#[tauri::command]
async fn open_workspace(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<Option<WorkspaceSession>> {
    let picked = app.dialog().file().blocking_pick_folder();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    attach_vault(&app, &mut guard, &path, false)?;
    persist_workspaces(&app, &guard);
    Ok(Some(snapshot_session(&guard, None)))
}
#[tauri::command]
fn remove_workspace(app: tauri::AppHandle, state: State<AppState>, workspace: String) -> Result<WorkspaceSession> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    guard.vaults.retain(|v| v.id != workspace);
    if guard.active_workspace.as_deref() == Some(workspace.as_str()) {
        guard.active_workspace = guard.vaults.iter().find(|v| !v.ephemeral).map(|v| v.id.clone());
    }
    persist_workspaces(&app, &guard);
    Ok(snapshot_session(&guard, None))
}
#[tauri::command]
fn restore_workspace(app: tauri::AppHandle, state: State<AppState>) -> Result<WorkspaceSession> {
    let saved = load_saved_workspaces(&app);
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    for folder in &saved.folders {
        let _ = attach_vault(&app, &mut guard, Path::new(folder), false);
    }
    if let Some(active) = saved.active {
        if guard.vaults.iter().any(|v| v.id == active && !v.ephemeral) {
            guard.active_workspace = Some(active);
        }
    }
    let mut initial_file = None;
    if let Some(target) = guard.pending_open.take() {
        let roots: Vec<PathBuf> = guard.vaults.iter().filter(|v| !v.ephemeral).map(|v| v.provider.root.clone()).collect();
        match resolve_launch_target(&target, &roots)? {
            LaunchTarget::Folder(folder) => {
                attach_vault(&app, &mut guard, &folder, false)?;
                persist_workspaces(&app, &guard);
            }
            LaunchTarget::WorkspaceFile { root, relative } => {
                let ws_id = attach_vault(&app, &mut guard, &root, false)?;
                initial_file = Some(InitialFile { workspace_path: ws_id, path: relative });
                persist_workspaces(&app, &guard);
            }
            LaunchTarget::StandaloneFile { parent, name } => {
                let ws_id = attach_vault(&app, &mut guard, &parent, true)?;
                initial_file = Some(InitialFile { workspace_path: ws_id, path: name });
                // Do not persist ephemeral vault to workspaces.json!
            }
        }
    }
    Ok(snapshot_session(&guard, initial_file))
}
#[tauri::command]
fn consume_external_open(app: tauri::AppHandle, state: State<AppState>) -> Result<Option<WorkspaceSession>> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    let Some(target) = guard.pending_open.take() else { return Ok(None) };
    let roots: Vec<PathBuf> = guard.vaults.iter().filter(|v| !v.ephemeral).map(|v| v.provider.root.clone()).collect();
    let initial_file = match resolve_launch_target(&target, &roots)? {
        LaunchTarget::Folder(folder) => {
            attach_vault(&app, &mut guard, &folder, false)?;
            persist_workspaces(&app, &guard);
            None
        }
        LaunchTarget::WorkspaceFile { root, relative } => {
            let ws_id = attach_vault(&app, &mut guard, &root, false)?;
            persist_workspaces(&app, &guard);
            Some(InitialFile { workspace_path: ws_id, path: relative })
        }
        LaunchTarget::StandaloneFile { parent, name } => {
            let ws_id = attach_vault(&app, &mut guard, &parent, true)?;
            // Do not persist ephemeral vault to workspaces.json!
            Some(InitialFile { workspace_path: ws_id, path: name })
        }
    };
    Ok(Some(snapshot_session(&guard, initial_file)))
}
#[tauri::command]
fn get_workspace_config(state: State<AppState>, workspace: Option<String>) -> Result<WorkspaceConfig> {
    with_workspace(&state, workspace.as_deref(), |p| ensure_studyapp_config(&p.root))
}
#[tauri::command]
fn save_workspace_config(state: State<AppState>, config: WorkspaceConfig, workspace: Option<String>) -> Result<WorkspaceConfig> {
    with_workspace(&state, workspace.as_deref(), |p| {
        write_studyapp_config(&p.root, &config)?;
        Ok(config)
    })
}
#[tauri::command]
async fn list_files(state: State<'_, AppState>, workspace: Option<String>) -> Result<Vec<Entry>> {
    let provider = LocalFilesystemProvider { root: with_workspace(&state, workspace.as_deref(), |p| Ok(p.root.clone()))? };
    tauri::async_runtime::spawn_blocking(move || provider.list()).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn read_file(state: State<AppState>, path: String, workspace: Option<String>) -> Result<Snapshot> {
    with_workspace(&state, workspace.as_deref(), |p| p.read(&path))
}
#[tauri::command]
fn write_file(state: State<AppState>, path: String, content: String, expected_revision: String, workspace: Option<String>) -> Result<Snapshot> {
    with_workspace(&state, workspace.as_deref(), |p| p.write(&path, &content, &expected_revision))
}
#[tauri::command]
fn create_file(state: State<AppState>, path: String, content: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| p.create(&path, &content))
}
#[tauri::command]
fn create_directory(state: State<AppState>, path: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| p.mkdir(&path))
}
#[tauri::command]
fn rename_file(state: State<AppState>, path: String, destination: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| p.rename(&path, &destination))
}
#[tauri::command]
fn move_entry(state: State<AppState>, path: String, workspace: String, destination: String, destination_workspace: String) -> Result<()> {
    let guard = state.0.lock().map_err(|e| e.to_string())?;
    let find = |id: &str| guard.vaults.iter().find(|v| v.id == id).map(|v| &v.provider).ok_or("Pasta de origem ou destino não está aberta.".to_string());
    find(&workspace)?.move_to(find(&destination_workspace)?, &path, &destination)
}

#[tauri::command]
fn delete_file(state: State<AppState>, path: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| p.delete(&path))
}
// Scanning vaults blocks, so run it off the IPC thread and keep the UI responsive.
#[tauri::command]
async fn search_content(state: State<'_, AppState>, query: String) -> Result<Vec<ContentMatch>> {
    let targets: Vec<(String, String, PathBuf)> = {
        let guard = state.0.lock().map_err(|e| e.to_string())?;
        if guard.vaults.is_empty() { return Err("Abra uma pasta primeiro.".into()); }
        guard.vaults.iter().map(|v| (v.id.clone(), v.name.clone(), v.provider.root.clone())).collect()
    };
    tauri::async_runtime::spawn_blocking(move || {
        let mut all = Vec::new();
        for (ws_path, ws_name, root) in targets {
            let remaining = MAX_MATCHES.saturating_sub(all.len());
            if remaining == 0 { break; }
            let provider = LocalFilesystemProvider { root };
            let hits = provider.search(&query, remaining)?;
            for hit in hits {
                all.push(ContentMatch {
                    workspace_path: ws_path.clone(),
                    workspace_name: ws_name.clone(),
                    path: hit.path,
                    name: hit.name,
                    line: hit.line,
                    text: hit.text,
                });
            }
        }
        Ok(all)
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
fn read_asset(state: State<AppState>, path: String, workspace: Option<String>) -> Result<String> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let target = p.resolve(&path, true)?;
        let ext = target.extension().unwrap_or_default().to_string_lossy().to_lowercase();
        let mime = match ext.as_str() { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif", "webp" => "image/webp", "avif" => "image/avif", _ => return Err("Formato de imagem não suportado. Use PNG, JPEG, GIF, WebP ou AVIF.".into()) };
        if fs::metadata(&target).map_err(|e| e.to_string())?.len() > 20 * 1024 * 1024 { return Err("Imagem excede 20 MB.".into()); }
        let bytes = fs::read(target).map_err(|e| e.to_string())?;
        Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
    })
}
#[tauri::command]
fn save_image(state: State<AppState>, directory: String, name: String, data_base64: String, workspace: Option<String>) -> Result<String> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let bytes = base64::engine::general_purpose::STANDARD.decode(data_base64.trim()).map_err(|e| format!("Imagem inválida: {e}"))?;
        p.save_image(&directory, &name, &bytes)
    })
}
#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<()> {
    let lower = url.to_lowercase();
    if !lower.starts_with("https://") && !lower.starts_with("http://") && !lower.starts_with("mailto:") { return Err("Link não permitido.".into()); }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}
#[tauri::command]
fn open_in_explorer(app: tauri::AppHandle, state: State<AppState>, path: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let target = if path.is_empty() { p.root.clone() } else { p.resolve(&path, true)? };
        if target.is_dir() {
            app.opener().open_path(target.to_string_lossy().into_owned(), None::<&str>).map_err(|e| e.to_string())
        } else {
            app.opener().reveal_item_in_dir(target).map_err(|e| e.to_string())
        }
    })
}
#[tauri::command]
fn open_attachment(app: tauri::AppHandle, state: State<AppState>, path: String, workspace: Option<String>) -> Result<()> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let target = p.resolve(&path, true)?;
        let ext = target.extension().unwrap_or_default().to_string_lossy().to_lowercase();
        if !target.is_file() || !["pdf", "txt", "csv", "docx", "xlsx", "pptx", "odt", "ods", "odp", "png", "jpg", "jpeg", "gif", "webp", "avif"].contains(&ext.as_str()) {
            return Err("Tipo de anexo não suportado. Use PDF, texto, imagens ou documentos Office/OpenDocument.".into());
        }
        app.opener().open_path(target.to_string_lossy().into_owned(), None::<&str>).map_err(|e| e.to_string())
    })
}

#[tauri::command]
async fn rebuild_index(state: State<'_, AppState>, workspace: Option<String>) -> Result<indexer::IndexStats> {
    let root = with_workspace(&state, workspace.as_deref(), |p| Ok(p.root.clone()))?;
    tauri::async_runtime::spawn_blocking(move || indexer::rebuild(&root))
        .await.map_err(|e| e.to_string())?
}

fn topic_summaries(db: &rusqlite::Connection, where_clause: &str, today: Option<&str>) -> Result<Vec<TopicSummary>> {
    let sql = format!(
        "SELECT path,id,titulo,categoria,tags_json,status,progresso,proxima_revisao FROM topics {}",
        where_clause
    );
    let mut stmt = db.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| {
        let tags_json: String = row.get(4)?;
        Ok(TopicSummary {
            path: row.get(0)?,
            id: row.get(1)?,
            titulo: row.get(2)?,
            categoria: row.get(3)?,
            tags: serde_json::from_str(&tags_json).unwrap_or_default(),
            status: row.get(5)?,
            progresso: row.get(6)?,
            proxima_revisao: row.get(7)?,
        })
    }).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows { out.push(row.map_err(|e| e.to_string())?); }
    let _ = today;
    Ok(out)
}

#[tauri::command]
fn list_indexed_topics(state: State<AppState>, workspace: Option<String>) -> Result<Vec<TopicSummary>> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let db = db::open(&p.root)?;
        topic_summaries(&db, "ORDER BY titulo COLLATE NOCASE", None)
    })
}

#[tauri::command]
fn search_topics(state: State<AppState>, query: String, workspace: Option<String>) -> Result<Vec<TopicSummary>> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let db = db::open(&p.root)?;
        let like = format!("%{}%", query.replace('%', "\\%").replace('_', "\\_"));
        let mut stmt = db.prepare(
            "SELECT path,id,titulo,categoria,tags_json,status,progresso,proxima_revisao FROM topics
             WHERE titulo LIKE ?1 ESCAPE '\\' OR categoria LIKE ?1 ESCAPE '\\' OR body_excerpt LIKE ?1 ESCAPE '\\'
             ORDER BY titulo COLLATE NOCASE"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([like], |row| {
            let tags_json: String = row.get(4)?;
            Ok(TopicSummary {
                path: row.get(0)?, id: row.get(1)?, titulo: row.get(2)?, categoria: row.get(3)?,
                tags: serde_json::from_str(&tags_json).unwrap_or_default(), status: row.get(5)?,
                progresso: row.get(6)?, proxima_revisao: row.get(7)?,
            })
        }).map_err(|e| e.to_string())?;
        rows.collect::<std::result::Result<Vec<_>, _>>().map_err(|e| e.to_string())
    })
}

#[tauri::command]
fn get_today_dashboard(state: State<AppState>, today_iso: String, workspace: Option<String>) -> Result<TodayDashboard> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let db = db::open(&p.root)?;
        let config = ensure_studyapp_config(&p.root)?;
        let mut due_stmt = db.prepare(
            "SELECT path,id,titulo,categoria,tags_json,status,progresso,proxima_revisao FROM topics
             WHERE proxima_revisao IS NULL OR proxima_revisao <= ?1
             ORDER BY proxima_revisao ASC"
        ).map_err(|e| e.to_string())?;
        let due_rows = due_stmt.query_map([&today_iso], |row| {
            let tags_json: String = row.get(4)?;
            Ok(TopicSummary {
                path: row.get(0)?, id: row.get(1)?, titulo: row.get(2)?, categoria: row.get(3)?,
                tags: serde_json::from_str(&tags_json).unwrap_or_default(), status: row.get(5)?,
                progresso: row.get(6)?, proxima_revisao: row.get(7)?,
            })
        }).map_err(|e| e.to_string())?;
        let due = due_rows.collect::<std::result::Result<Vec<_>, _>>().map_err(|e| e.to_string())?;
        let in_progress = topic_summaries(&db, "WHERE status = 'em_andamento' ORDER BY titulo COLLATE NOCASE", None)?;
        let completed: i64 = db.query_row(
            "SELECT COALESCE(reviews_count,0) FROM daily_activity WHERE activity_date=?1",
            [&today_iso], |row| row.get(0)
        ).unwrap_or(0);
        Ok(TodayDashboard { due_reviews: due, in_progress_topics: in_progress, completed_today_count: completed, daily_review_goal: config.daily_review_goal as i64 })
    })
}

#[tauri::command]
fn get_consistency_heatmap(state: State<AppState>, days: u32, workspace: Option<String>) -> Result<Vec<DailyActivityPoint>> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let db = db::open(&p.root)?;
        let mut stmt = db.prepare(
            "SELECT activity_date,reviews_count,edits_count,study_minutes FROM daily_activity
             ORDER BY activity_date DESC LIMIT ?1"
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([days], |row| Ok(DailyActivityPoint {
            activity_date: row.get(0)?, reviews_count: row.get(1)?, edits_count: row.get(2)?, study_minutes: row.get(3)?
        })).map_err(|e| e.to_string())?;
        rows.collect::<std::result::Result<Vec<_>, _>>().map_err(|e| e.to_string())
    })
}

#[tauri::command]
fn record_review(state: State<AppState>, topic_path: String, rating: String, workspace: Option<String>) -> Result<ReviewResult> {
    with_workspace(&state, workspace.as_deref(), |p| {
        let snapshot = p.read(&topic_path)?;
        let mut topic = frontmatter::parse_topic(&snapshot.content, &topic_path);
        let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let mut interval = topic.revisao.intervalo_dias;
        let previous_interval = interval;
        let mut repetitions = topic.revisao.repeticoes;
        let mut ease = topic.revisao.fator_facilidade;
        if ease == 0.0 { ease = 2.5; }
        let quality = match rating.as_str() { "errei" => 1, "dificil" => 3, "bom" => 4, "facil" => 5, _ => return Err("Avaliação inválida.".into()) };
        if rating == "errei" {
            repetitions = 0;
            interval = 1;
            ease = (ease - 0.20).max(1.3);
        } else if rating == "dificil" {
            if repetitions == 0 { interval = 1 } else if repetitions == 1 { interval = 3 } else { interval = ((interval as f64) * 1.2).round().max(1.0) as i64 }
        } else if rating == "bom" {
            if repetitions == 0 { interval = 1 } else if repetitions == 1 { interval = 6 } else { interval = ((interval as f64) * ease).round().max(1.0) as i64 }
        } else {
            if repetitions == 0 { interval = 4 } else if repetitions == 1 { interval = 10 } else { interval = ((interval as f64) * ease * 1.3).round().max(1.0) as i64 }
        }
        if rating != "errei" {
            ease = (ease + (0.1 - (5 - quality) as f64 * (0.08 + (5 - quality) as f64 * 0.02))).max(1.3);
        }
        ease = (ease * 100.0).round() / 100.0;
        if rating != "errei" { repetitions += 1; }
        let next_date = (chrono::NaiveDate::parse_from_str(&today, "%Y-%m-%d").map_err(|e| e.to_string())?
            + chrono::Duration::days(interval)).format("%Y-%m-%d").to_string();
        topic.revisao = frontmatter::ReviewMetadata {
            algoritmo: "sm2".into(), intervalo_dias: interval, fator_facilidade: ease,
            repeticoes: repetitions, proxima_revisao: Some(next_date),
        };
        let body = if let Some(idx) = snapshot.content.find("\n---\n") {
            let rest = snapshot.content[idx + 5..].trim_start_matches(['\r','\n']);
            rest.to_string()
        } else { snapshot.content.clone() };
        let yaml_text = serde_yaml::to_string(&topic).map_err(|e| e.to_string())?;
        let content = format!("---\n{}---\n{}", yaml_text.trim_end().trim_start_matches("---\n"), body);
        p.write(&topic_path, &content, &snapshot.revision)?;
        let db = db::open(&p.root)?;
        db.execute(
            "INSERT INTO review_logs(topic_id,topic_path,reviewed_at,review_date,rating,previous_interval,new_interval,new_ease_factor)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            rusqlite::params![topic.id, topic_path, chrono::Utc::now().to_rfc3339(), today, rating,
              previous_interval, interval, ease]
        ).map_err(|e| e.to_string())?;
        db.execute(
            "INSERT INTO daily_activity(activity_date,reviews_count,edits_count,study_minutes)
             VALUES(?1,1,0,0) ON CONFLICT(activity_date) DO UPDATE SET reviews_count=reviews_count+1",
            [&today]
        ).map_err(|e| e.to_string())?;
        Ok(ReviewResult { next_review: topic.revisao })
    })
}
pub fn run() {
    let initial_target = extract_launch_path(std::env::args());
    let state = AppState(Mutex::new(InnerState { vaults: Vec::new(), active_workspace: None, pending_open: initial_target }));
    tauri::Builder::default()
        .manage(state)
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            if let Some(target) = extract_launch_path(argv) {
                if let Ok(mut guard) = app.state::<AppState>().0.lock() {
                    guard.pending_open = Some(target);
                }
                let _ = app.emit("external-open-requested", ());
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![open_workspace, remove_workspace, restore_workspace, consume_external_open, get_workspace_config, save_workspace_config, list_files, read_file, write_file, create_file, create_directory, rename_file, move_entry, delete_file, read_asset, save_image, search_content, open_external, open_in_explorer, open_attachment, rebuild_index, list_indexed_topics, search_topics, get_today_dashboard, record_review, get_consistency_heatmap])
        .run(tauri::generate_context!()).expect("Falha ao iniciar Senecal");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn extracts_first_non_flag_launch_path() {
        assert_eq!(extract_launch_path(["senecal.exe"]), None);
        assert_eq!(extract_launch_path(["senecal.exe", "--flag", "C:\\Notas\\doc.md"]), Some(PathBuf::from("C:\\Notas\\doc.md")));
        assert_eq!(extract_launch_path(["senecal.exe", "C:\\Notas"]), Some(PathBuf::from("C:\\Notas")));
    }
    #[test] fn initializes_and_updates_studyapp_config_atomically() {
        let dir = tempfile::tempdir().unwrap();
        let cfg = ensure_studyapp_config(dir.path()).unwrap();
        assert_eq!(cfg, WorkspaceConfig::default());
        assert!(studyapp_config_path(dir.path()).is_file());
        let updated = WorkspaceConfig { daily_review_goal: 10, ..cfg };
        write_studyapp_config(dir.path(), &updated).unwrap();
        assert_eq!(ensure_studyapp_config(dir.path()).unwrap().daily_review_goal, 10);
        assert!(is_ignored_watch_path(dir.path(), &studyapp_config_path(dir.path())));
        assert!(!is_ignored_watch_path(dir.path(), &dir.path().join("Rust/basico.md")));
    }
    #[test] fn resolves_folder_and_markdown_targets() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("Projetos");
        fs::create_dir_all(&sub).unwrap();
        let note = sub.join("ideia.md");
        fs::write(&note, "# Ideia").unwrap();
        let txt = sub.join("outro.txt");
        fs::write(&txt, "texto").unwrap();

        match resolve_launch_target(&sub, &[]).unwrap() {
            LaunchTarget::Folder(folder) => assert_eq!(folder, sub.canonicalize().unwrap()),
            _ => panic!("Expected Folder target"),
        }

        match resolve_launch_target(&note, &[]).unwrap() {
            LaunchTarget::StandaloneFile { parent, name } => {
                assert_eq!(parent, sub.canonicalize().unwrap());
                assert_eq!(name, "ideia.md");
            }
            _ => panic!("Expected StandaloneFile target"),
        }

        match resolve_launch_target(&note, &[dir.path().to_path_buf()]).unwrap() {
            LaunchTarget::WorkspaceFile { root, relative } => {
                assert_eq!(root, dir.path().canonicalize().unwrap());
                assert_eq!(relative, "Projetos/ideia.md");
            }
            _ => panic!("Expected WorkspaceFile target"),
        }

        assert!(resolve_launch_target(&txt, &[]).is_err());
    }
}

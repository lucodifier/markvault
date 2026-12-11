use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{fs, io::Write, path::{Component, Path, PathBuf}};

pub type Result<T> = std::result::Result<T, String>;
const MAX_DOCUMENT: u64 = 16 * 1024 * 1024;

#[derive(Clone, Debug, Serialize)]
pub struct Snapshot {
    pub content: String,
    pub revision: String,
}
#[derive(Serialize)]
pub struct Entry {
    pub path: String,
    pub name: String,
    pub directory: bool,
    pub children: Vec<Entry>,
}
#[derive(Debug, Serialize)]
pub struct ContentMatch {
    pub path: String,
    pub name: String,
    pub line: usize,
    pub text: String,
}

pub struct LocalFilesystemProvider {
    pub root: PathBuf,
}

pub fn check_not_link(meta: &fs::Metadata) -> Result<()> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err("Links e junctions não são permitidos.".into());
        }
    }
    if meta.file_type().is_symlink() {
        return Err("Links simbólicos não são permitidos.".into());
    }
    Ok(())
}

fn validate_component_name(name: &str) -> Result<()> {
    if name.ends_with('.') || name.ends_with(' ') || name.chars().any(|c| c.is_control() || "<>\"|?*".contains(c)) {
        return Err("Nome de arquivo inválido.".into());
    }
    let base = name.split('.').next().unwrap_or("").to_uppercase();
    if ["CON", "PRN", "AUX", "NUL"].contains(&base.as_str()) ||
       (base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && matches!(base.as_bytes()[3], b'1'..=b'9')) {
        return Err("Nome reservado pelo Windows.".into());
    }
    Ok(())
}

impl LocalFilesystemProvider {
    pub fn new(root: &Path) -> Result<Self> {
        let root = root.canonicalize().map_err(|e| e.to_string())?;
        if !root.is_dir() {
            return Err("Selecione um diretório.".into());
        }
        Ok(Self { root })
    }

    pub fn resolve(&self, relative: &str, exists: bool) -> Result<PathBuf> {
        if relative.is_empty() || relative.contains('\\') || relative.contains(':') || relative.contains('\0') {
            return Err("Caminho relativo inválido.".into());
        }
        let path = Path::new(relative);
        if path.components().any(|c| !matches!(c, Component::Normal(_))) {
            return Err("O caminho deve permanecer dentro do workspace.".into());
        }
        let mut target = self.root.clone();
        let count = path.components().count();
        for (i, component) in path.components().enumerate() {
            let name = component.as_os_str().to_string_lossy();
            validate_component_name(&name)?;
            target.push(component);
            match fs::symlink_metadata(&target) {
                Ok(meta) => {
                    check_not_link(&meta)?;
                    let canonical = target.canonicalize().map_err(|e| e.to_string())?;
                    if !canonical.starts_with(&self.root) {
                        return Err("Acesso fora do workspace.".into());
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound && !exists && i == count - 1 => {}
                Err(e) => return Err(e.to_string()),
            }
        }
        Ok(target)
    }

    fn markdown(&self, path: &str, exists: bool) -> Result<PathBuf> {
        if !path.to_lowercase().ends_with(".md") {
            return Err("Somente documentos .md são editáveis.".into());
        }
        self.resolve(path, exists)
    }

    pub fn list(&self) -> Result<Vec<Entry>> {
        self.list_at(&self.root, 0)
    }

    fn list_at(&self, dir: &Path, depth: usize) -> Result<Vec<Entry>> {
        if depth > 64 {
            return Err("A árvore excedeu 64 níveis de diretórios.".into());
        }
        let mut entries = vec![];
        for item in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            let path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            // Ignore internal temp files, studyapp folder, and VCS/dependency folders
            if name.starts_with(".studyapp") || [".git", "node_modules"].contains(&name.as_str()) {
                continue;
            }
            if validate_component_name(&name).is_err() {
                continue;
            }
            let Ok(meta) = fs::symlink_metadata(&path) else { continue };
            if check_not_link(&meta).is_err() {
                continue;
            }
            let directory = meta.is_dir();
            if !directory && !path.to_string_lossy().to_lowercase().ends_with(".md") {
                continue;
            }
            let relative = path.strip_prefix(&self.root).map_err(|e| e.to_string())?.to_string_lossy().replace('\\', "/");
            let children = if directory {
                self.list_at(&path, depth + 1)?
            } else {
                vec![]
            };
            entries.push(Entry { path: relative, name, directory, children });
        }
        entries.sort_by(|a, b| b.directory.cmp(&a.directory).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
        Ok(entries)
    }

    pub fn read(&self, path: &str) -> Result<Snapshot> {
        let path = self.markdown(path, true)?;
        if fs::metadata(&path).map_err(|e| e.to_string())?.len() > MAX_DOCUMENT {
            return Err("Documento excede o limite de 16 MB.".into());
        }
        let content = fs::read_to_string(path).map_err(|e| e.to_string())?;
        Ok(snapshot(content))
    }

    pub fn write(&self, path: &str, content: &str, expected: &str) -> Result<Snapshot> {
        if content.len() as u64 > MAX_DOCUMENT {
            return Err("Documento excede o limite de 16 MB.".into());
        }
        let target = self.markdown(path, true)?;
        if self.read(path)?.revision != expected {
            return Err("CONFLICT: o arquivo foi alterado externamente.".into());
        }
        let parent = target.parent().ok_or("Diretório inválido")?;
        let mut temp = tempfile::Builder::new().prefix(".studyapp-").tempfile_in(parent).map_err(|e| e.to_string())?;
        temp.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
        temp.as_file().set_permissions(fs::metadata(&target).map_err(|e| e.to_string())?.permissions()).map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        // Recheck immediately before replacement so edits during temp-file creation conflict too.
        if self.read(path)?.revision != expected {
            return Err("CONFLICT: o arquivo foi alterado durante o salvamento.".into());
        }
        temp.persist(&target).map_err(|e| e.to_string())?;
        Ok(snapshot(content.into()))
    }

    pub fn create(&self, path: &str, content: &str) -> Result<()> {
        if content.len() as u64 > MAX_DOCUMENT {
            return Err("Documento excede o limite de 16 MB.".into());
        }
        let target = self.markdown(path, false)?;
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(target).map_err(|e| e.to_string())?;
        file.write_all(content.as_bytes()).and_then(|_| file.sync_all()).map_err(|e| e.to_string())
    }

    pub fn mkdir(&self, path: &str) -> Result<()> {
        fs::create_dir(self.resolve(path, false)?).map_err(|e| e.to_string())
    }

    pub fn rename(&self, path: &str, destination: &str) -> Result<()> {
        let source = self.resolve(path, true)?;
        let target = self.resolve(destination, false)?;
        if source.is_file() {
            if !path.to_lowercase().ends_with(".md") || !destination.to_lowercase().ends_with(".md") {
                return Err("Somente documentos .md podem ser renomeados.".into());
            }
        }
        if target.exists() {
            return Err("Já existe um item com esse nome.".into());
        }
        fs::rename(source, target).map_err(|e| e.to_string())
    }

    pub fn delete(&self, path: &str) -> Result<()> {
        let target = self.resolve(path, true)?;
        if target.is_dir() {
            fs::remove_dir_all(target).map_err(|e| e.to_string())
        } else {
            if !path.to_lowercase().ends_with(".md") {
                return Err("Somente documentos .md podem ser excluídos.".into());
            }
            fs::remove_file(target).map_err(|e| e.to_string())
        }
    }

    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<ContentMatch>> {
        let needle = query.to_lowercase();
        if needle.is_empty() { return Ok(Vec::new()); }
        let mut matches = Vec::new();
        self.search_at(&self.root, &needle, limit, &mut matches)?;
        Ok(matches)
    }

    fn search_at(&self, dir: &Path, needle: &str, limit: usize, matches: &mut Vec<ContentMatch>) -> Result<()> {
        if matches.len() >= limit { return Ok(()); }
        for item in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            let path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "node_modules" { continue; }
            let meta = fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
            check_not_link(&meta)?;
            if meta.is_dir() { self.search_at(&path, needle, limit, matches)?; continue; }
            if !name.to_lowercase().ends_with(".md") { continue; }
            let Ok(content) = fs::read_to_string(&path) else { continue };
            let relative = path.strip_prefix(&self.root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
            for (index, line) in content.lines().enumerate() {
                if line.to_lowercase().contains(needle) {
                    matches.push(ContentMatch { path: relative.clone(), name: name.clone(), line: index + 1, text: line.trim().to_string() });
                    if matches.len() >= limit { break; }
                }
            }
        }
        Ok(())
    }

    pub fn move_to(&self, destination: &LocalFilesystemProvider, path: &str, destination_dir: &str) -> Result<()> {
        let source = self.resolve(path, true)?;
        let destination_name = if destination_dir.is_empty() {
            source.file_name().ok_or("Nome de arquivo inválido.")?.to_string_lossy().into_owned()
        } else {
            format!("{}/{}", destination_dir.trim_end_matches('/'), source.file_name().ok_or("Nome de arquivo inválido.")?.to_string_lossy())
        };
        let target = destination.resolve(&destination_name, false)?;
        if target.exists() { return Err("Já existe um item no destino.".into()); }
        fs::rename(source, target).map_err(|e| e.to_string())
    }

    pub fn save_image(&self, directory: &str, name: &str, data: &[u8]) -> Result<String> {
        validate_component_name(name)?;
        let dir = self.resolve(directory, false)?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let target = dir.join(name);
        check_not_link(&fs::symlink_metadata(&dir).map_err(|e| e.to_string())?)?;
        let mut temp = tempfile::Builder::new().prefix(".senecal-").tempfile_in(&dir).map_err(|e| e.to_string())?;
        temp.write_all(data).map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        temp.persist(&target).map_err(|e| e.to_string())?;
        Ok(target.strip_prefix(&self.root).unwrap_or(&target).to_string_lossy().replace('\\', "/"))
    }
}

fn snapshot(content: String) -> Snapshot {
    let revision = format!("{:x}", Sha256::digest(content.as_bytes()));
    Snapshot { content, revision }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn vault() -> (tempfile::TempDir, LocalFilesystemProvider) {
        let d = tempfile::tempdir().unwrap();
        let p = LocalFilesystemProvider::new(d.path()).unwrap();
        (d, p)
    }

    #[test]
    fn lifecycle_utf8() {
        let (_d, p) = vault();
        p.mkdir("Estudos").unwrap();
        p.create("Estudos/ação.md", "# Olá 🌱").unwrap();
        let old = p.read("Estudos/ação.md").unwrap();
        assert_eq!(old.content, "# Olá 🌱");
        let new = p.write("Estudos/ação.md", "novo", &old.revision).unwrap();
        assert_ne!(old.revision, new.revision);
        p.rename("Estudos/ação.md", "Estudos/renomeado.md").unwrap();
        assert_eq!(p.list().unwrap()[0].children[0].name, "renomeado.md");
        p.delete("Estudos").unwrap();
        assert!(p.list().unwrap().is_empty());
    }

    #[test]
    fn external_edits_conflict() {
        let (d, p) = vault();
        p.create("a.md", "inicial").unwrap();
        let old = p.read("a.md").unwrap();
        fs::write(d.path().join("a.md"), "externo").unwrap();
        assert!(p.write("a.md", "local", &old.revision).unwrap_err().contains("CONFLICT"));
        assert_eq!(p.read("a.md").unwrap().content, "externo");
    }

    #[test]
    fn invalid_operations_preserve_files() {
        let (_d, p) = vault();
        for path in ["../out.md", "/out.md", "C:/out.md", "a/../../out.md", "CON.md", "foo.md.", "a\\b.md"] {
            assert!(p.create(path, "bad").is_err(), "{path}");
        }
        p.create("a.md", "keep").unwrap();
        assert!(p.create("a.md", "replace").is_err());
        p.create("b.md", "other").unwrap();
        assert!(p.rename("a.md", "b.md").is_err());
        assert!(p.read("missing.md").is_err());
        assert!(p.write("missing.md", "x", "x").is_err());
        assert!(p.create("no-parent/a.md", "").is_err());
        assert!(p.delete("").is_err());
        assert_eq!(p.read("a.md").unwrap().content, "keep");
    }

    #[test]
    fn listing_reflects_external_changes() {
        let (d, p) = vault();
        fs::write(d.path().join("outside.MD"), "hello").unwrap();
        assert_eq!(p.list().unwrap()[0].name, "outside.MD");
        fs::remove_file(d.path().join("outside.MD")).unwrap();
        assert!(p.list().unwrap().is_empty());
    }

    #[test]
    fn rejects_studyapp_folder() {
        let (d, p) = vault();
        fs::create_dir_all(d.path().join(".studyapp")).unwrap();
        fs::write(d.path().join(".studyapp/config.json"), "{}").unwrap();
        assert!(p.list().unwrap().is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinks() {
        let (d, p) = vault();
        let outside = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), d.path().join("link")).unwrap();
        assert!(p.create("link/escape.md", "bad").is_err());
        assert!(p.list().unwrap().is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn rejects_junctions() {
        let (d, p) = vault();
        let outside = tempfile::tempdir().unwrap();
        let status = std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(d.path().join("link")).arg(outside.path()).status().unwrap();
        assert!(status.success());
        assert!(p.create("link/escape.md", "bad").is_err());
        assert!(p.list().unwrap().is_empty());
        fs::remove_dir(d.path().join("link")).unwrap();
    }
}
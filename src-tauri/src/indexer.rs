use std::{fs, path::Path, time::Instant};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexStats { pub indexed_count: usize, pub duration_ms: u128 }

fn walk(db: &rusqlite::Connection, root: &Path, dir: &Path, count: &mut usize) -> Result<(), String> {
    for item in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let path = item.path();
        let name = item.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name == "node_modules" { continue; }
        if path.is_dir() { walk(db, root, &path, count)?; continue; }
        if path.extension().and_then(|v| v.to_str()).map(|v| v.eq_ignore_ascii_case("md")).unwrap_or(false) {
            if let Ok(raw) = fs::read_to_string(&path) {
                let relative = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
                crate::db::upsert_topic(db, root, &relative, &raw)?;
                *count += 1;
            }
        }
    }
    Ok(())
}

pub fn rebuild(root: &Path) -> Result<IndexStats, String> {
    let started = Instant::now();
    let db = crate::db::open(root)?;
    db.execute("DELETE FROM topics", []).map_err(|e| e.to_string())?;
    let mut count = 0;
    walk(&db, root, root, &mut count)?;
    Ok(IndexStats { indexed_count: count, duration_ms: started.elapsed().as_millis() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rebuilds_1000_markdown_files() {
        let dir = tempfile::tempdir().unwrap();
        for index in 0..1000 {
            fs::write(dir.path().join(format!("topic-{index}.md")), format!("---\nid: topic-{index}\ntitulo: Topic {index}\ncategoria: Teste\nstatus: em_andamento\nprogresso: 50\n---\nConteudo")).unwrap();
        }
        let stats = rebuild(dir.path()).unwrap();
        assert_eq!(stats.indexed_count, 1000);
        assert!(stats.duration_ms < 2000, "indexação levou {}ms", stats.duration_ms);
    }
}

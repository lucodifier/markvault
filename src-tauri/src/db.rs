use rusqlite::{Connection, params};
use sha2::Digest;
use std::{path::Path, fs};

pub fn open(root: &Path) -> Result<Connection, String> {
    let dir = root.join(".studyapp");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let db = Connection::open(dir.join("index.db")).map_err(|e| e.to_string())?;
    db.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA user_version = 1;").map_err(|e| e.to_string())?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS topics (
          path TEXT PRIMARY KEY, id TEXT NOT NULL, titulo TEXT NOT NULL, categoria TEXT NOT NULL,
          tags_json TEXT NOT NULL, status TEXT NOT NULL, progresso INTEGER NOT NULL,
          conexoes_json TEXT NOT NULL, fontes_json TEXT NOT NULL,
          algoritmo TEXT NOT NULL DEFAULT 'sm2', intervalo_dias INTEGER NOT NULL DEFAULT 0,
          fator_facilidade REAL NOT NULL DEFAULT 2.5, repeticoes INTEGER NOT NULL DEFAULT 0,
          proxima_revisao TEXT, criado_em TEXT, atualizado_em TEXT,
          body_excerpt TEXT NOT NULL DEFAULT '', file_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS review_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT, topic_id TEXT NOT NULL, topic_path TEXT NOT NULL,
          reviewed_at TEXT NOT NULL, review_date TEXT NOT NULL, rating TEXT NOT NULL,
          previous_interval INTEGER NOT NULL, new_interval INTEGER NOT NULL, new_ease_factor REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS daily_activity (
          activity_date TEXT PRIMARY KEY, reviews_count INTEGER NOT NULL DEFAULT 0,
          edits_count INTEGER NOT NULL DEFAULT 0, study_minutes INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS study_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT, topic_path TEXT NOT NULL, started_at TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL DEFAULT 0
        );",
    ).map_err(|e| e.to_string())?;
    Ok(db)
}

pub fn upsert_topic(db: &Connection, root: &Path, relative_path: &str, raw: &str) -> Result<(), String> {
    let topic = crate::frontmatter::parse_topic(raw, relative_path);
    let tags = serde_json::to_string(&topic.tags).map_err(|e| e.to_string())?;
    let conexoes = serde_json::to_string(&topic.conexoes).map_err(|e| e.to_string())?;
    let fontes = serde_json::to_string(&topic.fontes).map_err(|e| e.to_string())?;
    let hash = format!("{:x}", sha2::Sha256::digest(raw.as_bytes()));
    let excerpt = raw.chars().take(500).collect::<String>();
    db.execute(
        "INSERT INTO topics (
          path,id,titulo,categoria,tags_json,status,progresso,conexoes_json,fontes_json,
          algoritmo,intervalo_dias,fator_facilidade,repeticoes,proxima_revisao,criado_em,atualizado_em,body_excerpt,file_hash
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(path) DO UPDATE SET id=excluded.id,titulo=excluded.titulo,categoria=excluded.categoria,
          tags_json=excluded.tags_json,status=excluded.status,progresso=excluded.progresso,
          conexoes_json=excluded.conexoes_json,fontes_json=excluded.fontes_json,
          algoritmo=excluded.algoritmo,intervalo_dias=excluded.intervalo_dias,
          fator_facilidade=excluded.fator_facilidade,repeticoes=excluded.repeticoes,
          proxima_revisao=excluded.proxima_revisao,criado_em=excluded.criado_em,
          atualizado_em=excluded.atualizado_em,body_excerpt=excluded.body_excerpt,file_hash=excluded.file_hash",
        params![relative_path, topic.id, topic.titulo, topic.categoria, tags, topic.status,
          topic.progresso, conexoes, fontes, topic.revisao.algoritmo, topic.revisao.intervalo_dias,
          topic.revisao.fator_facilidade, topic.revisao.repeticoes, topic.revisao.proxima_revisao,
          topic.criado_em, topic.atualizado_em, excerpt, hash],
    ).map_err(|e| e.to_string())?;
    let _ = root;
    Ok(())
}

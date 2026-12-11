use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct ReviewMetadata {
    #[serde(default)]
    pub algoritmo: String,
    #[serde(default)]
    pub intervalo_dias: i64,
    #[serde(default)]
    pub fator_facilidade: f64,
    #[serde(default)]
    pub repeticoes: i64,
    #[serde(default)]
    pub proxima_revisao: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct TopicMetadata {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub titulo: String,
    #[serde(default)]
    pub categoria: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub progresso: i64,
    #[serde(default)]
    pub conexoes: Vec<String>,
    #[serde(default)]
    pub fontes: Vec<serde_yaml::Value>,
    #[serde(default)]
    pub revisao: ReviewMetadata,
    #[serde(default)]
    pub criado_em: String,
    #[serde(default)]
    pub atualizado_em: String,
}

pub fn parse_topic(raw: &str, fallback_path: &str) -> TopicMetadata {
    let mut topic = TopicMetadata::default();
    if let Some(text) = raw.strip_prefix("---\n").or_else(|| raw.strip_prefix("---\r\n")) {
        if let Some((yaml_text, _)) = text.split_once("\n---") {
            if let Ok(parsed) = serde_yaml::from_str::<TopicMetadata>(yaml_text) {
                topic = parsed;
            }
        }
    }
    if topic.id.is_empty() {
        topic.id = fallback_path.trim_end_matches(".md").replace(['/', '\\'], "-");
    }
    if topic.titulo.is_empty() {
        topic.titulo = std::path::Path::new(fallback_path)
            .file_stem().unwrap_or_default().to_string_lossy().into_owned();
    }
    if topic.categoria.is_empty() { topic.categoria = "Geral".into(); }
    if topic.status.is_empty() { topic.status = "quero_estudar".into(); }
    if topic.revisao.algoritmo.is_empty() { topic.revisao.algoritmo = "sm2".into(); }
    if topic.revisao.fator_facilidade == 0.0 { topic.revisao.fator_facilidade = 2.5; }
    topic
}

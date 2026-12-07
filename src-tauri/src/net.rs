//! HTTP proxy for AI provider APIs (avoids CORS restrictions of the webview) and environment API-key detection.

use serde::{Deserialize, Serialize};
use std::{collections::HashMap, time::Duration};

#[derive(Deserialize)]
pub struct HttpRequest {
    url: String,
    method: String,
    #[serde(default)]
    headers: HashMap<String, String>,
    body: Option<String>,
    timeout_secs: Option<u64>,
}

#[derive(Serialize)]
pub struct HttpResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

#[tauri::command]
pub async fn http_request(req: HttpRequest) -> Result<HttpResponse, String> {
    if !(req.url.starts_with("https://") || req.url.starts_with("http://")) {
        return Err("Only http(s) URLs are allowed".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(20))
            .timeout(Duration::from_secs(req.timeout_secs.unwrap_or(900)))
            .build();
        let mut r = agent.request(&req.method.to_uppercase(), &req.url);
        for (k, v) in &req.headers {
            r = r.set(k, v);
        }
        let res = match req.body {
            Some(b) => r.send_string(&b),
            None => r.call(),
        };
        let resp = match res {
            Ok(r) => r,
            Err(ureq::Error::Status(_, r)) => r,
            Err(e) => return Err(e.to_string()),
        };
        let status = resp.status();
        let mut headers = HashMap::new();
        for name in resp.headers_names() {
            if let Some(v) = resp.header(&name) {
                headers.insert(name.to_lowercase(), v.to_string());
            }
        }
        let body = resp.into_string().map_err(|e| e.to_string())?;
        Ok(HttpResponse { status, headers, body })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Returns the values of the requested environment variables that are set (API keys detected on this machine).
#[tauri::command]
pub fn read_env_keys(names: Vec<String>) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for n in names {
        if !n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            continue;
        }
        if let Ok(v) = std::env::var(&n) {
            if !v.trim().is_empty() {
                out.insert(n, v);
            }
        }
    }
    out
}

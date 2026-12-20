//! Optional metadata-only connectors. Tokens live only for one explicit request.
// Never include a URL, a response body or a reqwest error in diagnostics.
use reqwest::blocking::{Client, Response};
use serde::Serialize;
use serde_json::{json, Value};
use std::{io::Read, time::Duration};

type Answer<T> = Result<T, &'static str>;
#[derive(Debug, Serialize)]
pub struct Entry {
    pub id: String,
    pub title: String,
    pub done: Option<bool>,
    pub url: String,
}

fn label(value: &str) -> Option<String> {
    let s: String = value.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.is_empty() || s.chars().count() > 180 {
        None
    } else {
        Some(s)
    }
}
fn identifier(s: &str) -> bool {
    (8..=100).contains(&s.len())
        && s.bytes()
            .all(|x| x.is_ascii_alphanumeric() || x == b'_' || x == b'-')
}
fn parse(source: &str, target: &str, v: &Value) -> Answer<Vec<Entry>> {
    let key = match source {
        "youtube" => "items",
        "notion" => "results",
        "telegram" => "result",
        _ => return Err("Unknown source"),
    };
    let rows = v[key].as_array().ok_or("Unsupported response")?;
    let mut entries = Vec::new();
    for row in rows.iter().take(50) {
        let entry: Option<Entry> = (|| match source {
            "youtube" => {
                let id = row.pointer("/snippet/resourceId/videoId")?.as_str()?;
                if !identifier(id) || id.len() != 11 {
                    return None;
                }
                let title = label(row.pointer("/snippet/title")?.as_str()?)?;
                if ["Deleted video", "Private video"].contains(&title.as_str()) {
                    return None;
                }
                Some(Entry {
                    id: format!("yt:{target}:{id}"),
                    title,
                    done: Some(false),
                    url: format!("https://www.youtube.com/watch?v={id}&list={target}"),
                })
            }
            "telegram" => {
                let message = &row["message"];
                if message.pointer("/chat/type")?.as_str()? != "private"
                    || message.pointer("/chat/id")?.as_i64()?.to_string() != target
                    || message.pointer("/from/id")?.as_i64()?.to_string() != target
                    || message.get("forward_origin").is_some()
                {
                    return None;
                }
                let title = label(message["text"].as_str()?.strip_prefix("/rustyday ")?)?;
                // A remote message can only become a proposed task, never a command or provider prompt.
                Some(Entry {
                    id: format!("tg:{}", row["update_id"].as_u64()?),
                    title,
                    done: Some(false),
                    url: String::new(),
                })
            }
            "notion" => {
                let id = uuid::Uuid::parse_str(row["id"].as_str()?).ok()?;
                if row["archived"] == true || row["in_trash"] == true {
                    return None;
                }
                let properties = row["properties"].as_object()?;
                let title = properties.values().find(|x| x["type"] == "title")?["title"]
                    .as_array()?
                    .iter()
                    .filter_map(|v| v["plain_text"].as_str())
                    .collect::<String>();
                let done = properties.get("Done").and_then(|x| x["checkbox"].as_bool());
                Some(Entry {
                    id: format!("notion:{id}"),
                    title: label(&title)?,
                    done,
                    url: format!("https://www.notion.so/{}", id.simple()),
                })
            }
            _ => None,
        })();
        if let Some(e) = entry {
            if !entries.iter().any(|old: &Entry| old.id == e.id) {
                entries.push(e)
            }
        }
    }
    Ok(entries)
}
fn receive(response: reqwest::Result<Response>) -> Answer<Value> {
    let r = response.map_err(|_| "Connection failed. Check your network.")?;
    if !r.status().is_success() {
        return Err(match r.status().as_u16() {
            401 | 403 => "Access denied. Verify the credential and sharing settings.",
            409 => "A webhook or another client is using this bot.",
            429 => "Rate limit reached. Try again later.",
            _ => "Service rejected this request. Check the identifier.",
        });
    }
    let mut data = Vec::new();
    r.take(1_048_577)
        .read_to_end(&mut data)
        .map_err(|_| "Transfer interrupted")?;
    if data.len() > 1_048_576 {
        return Err("Preview exceeds 1 MiB");
    }
    serde_json::from_slice(&data).map_err(|_| "Invalid service response")
}
fn fetch(source: &str, target: &str, token: &str) -> Answer<Vec<Entry>> {
    if !(12..=1024).contains(&token.len())
        || !token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_:.".contains(&b))
    {
        return Err("Check the service credential");
    }
    let client = Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(16))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "Network unavailable")?;
    let response = match source {
        "youtube" if identifier(target) => client
            .get("https://www.googleapis.com/youtube/v3/playlistItems")
            .header("X-Goog-Api-Key", token)
            .query(&[
                ("part", "snippet"),
                ("playlistId", target),
                ("maxResults", "50"),
                ("fields", "items(snippet(title,resourceId/videoId))"),
            ])
            .send(),
        "notion" => {
            let id = uuid::Uuid::parse_str(target).map_err(|_| "Enter a Notion data source ID")?;
            client
                .post(format!("https://api.notion.com/v1/data_sources/{id}/query"))
                .header("Notion-Version", "2026-12-01")
                .bearer_auth(token)
                .query(&[
                    ("filter_properties", "title"),
                    ("filter_properties", "Done"),
                ])
                .json(&json!({"page_size":50}))
                .send()
        }
        "telegram"
            if target.parse::<u64>().is_ok() && target.len() <= 18 && token.contains(':') =>
        {
            client
                .post(format!("https://api.telegram.org/bot{token}/getUpdates"))
                .json(&json!({"limit":50,"timeout":0}))
                .send()
        }
        _ => return Err("Invalid source or identifier"),
    };
    let mut entries = parse(source, target, &receive(response)?)?;
    if source == "telegram" {
        let bot = token
            .split_once(':')
            .and_then(|v| v.0.parse::<u64>().ok())
            .ok_or("Invalid bot identifier")?;
        for entry in &mut entries {
            entry.id = format!("{}:{bot}", entry.id);
        }
    }
    Ok(entries)
}
#[tauri::command]
pub async fn preview_metadata(source: String, target: String, token: String) -> Answer<Vec<Entry>> {
    tauri::async_runtime::spawn_blocking(move || fetch(&source, target.trim(), token.trim()))
        .await
        .map_err(|_| "Preview interrupted")?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn youtube_drops_private_and_duplicates() {
        let item = json!({"snippet":{"title":"Lecture 01","resourceId":{"videoId":"12345678901"}}});
        let v = json!({"items":[item,item,{"snippet":{"title":"Private video","resourceId":{"videoId":"abcdefghijk"}}}]});
        let rows = parse("youtube", "abcdefghi", &v).unwrap();
        assert_eq!(rows.len(), 1);
        assert!(rows[0].url.ends_with("&list=abcdefghi"));
    }
    #[test]
    fn telegram_exact_sender_command_and_private_only() {
        let msg = json!({"chat":{"type":"private","id":123},"from":{"id":123},"text":"/rustyday Review tomorrow"});
        let mut wrong = msg.clone();
        wrong["from"]["id"] = json!(4);
        let mut group = msg.clone();
        group["chat"]["type"] = json!("group");
        let mut note = msg.clone();
        note["text"] = json!("Unrequested");
        let v = json!({"result":[{"update_id":1,"message":msg},{"update_id":2,"message":wrong},{"update_id":3,"message":group},{"update_id":4,"message":note}]});
        let rows = parse("telegram", "123", &v).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, "Review tomorrow");
        assert!(parse("telegram", "999", &v).unwrap().is_empty())
    }
    #[test]
    fn notion_no_notes_or_page_body() {
        let v = json!({"results":[{"id":"ab21c627-98ff-4b20-927b-7689817fc553","properties":{"Task":{"type":"title","title":[{"plain_text":"Check in"}]},"Done":{"checkbox":true},"Notes":{"plain_text":"hidden"}}}]});
        let rows = parse("notion", "", &v).unwrap();
        assert_eq!(rows[0].done, Some(true));
        assert_eq!(rows[0].title, "Check in");
        assert!(!serde_json::to_string(&rows).unwrap().contains("hidden"))
    }
}

//! Foreground-only sync. Sessions stay in the host, outside the planner VM.
use crate::daycore::step;
use serde_json::{json, Value};
use std::{io::Read, time::Duration};

pub fn matches(policy: &str, session: &str) -> bool {
    let Ok(p) = serde_json::from_str::<Value>(policy) else {
        return false;
    };
    let owner = p["owner"].as_str().unwrap_or_default();
    if owner.is_empty() {
        return session.is_empty();
    }
    let Ok(s) = serde_json::from_str::<Value>(session) else {
        return false;
    };
    let Some(url) = s["url"].as_str() else {
        return false;
    };
    let host = url.trim_end_matches('/');
    s["owner"] == owner
        && owner.starts_with(&format!("{host}/"))
        && host
            .strip_prefix("https://")
            .and_then(|v| v.strip_suffix(".supabase.co"))
            .is_some_and(|id| {
                !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            })
}
#[derive(Debug)]
pub enum Failure {
    Expired,
    Network,
}
pub fn sync(
    p: &Value,
    session: &str,
    raw: &str,
    active: impl Fn() -> bool,
) -> Result<Value, Failure> {
    use Failure::*;
    if !matches(&p.to_string(), session) || session.is_empty() {
        return Err(Network);
    }
    let s: Value = serde_json::from_str(session).map_err(|_| Network)?;
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| Network)?;
    let rpc = |name: &str, body: &Value| -> Result<String, Failure> {
        if !active() {
            return Err(Network);
        }
        let response = client
            .post(format!(
                "{}/rest/v1/rpc/{name}",
                s["url"].as_str().ok_or(Network)?.trim_end_matches('/')
            ))
            .header("apikey", s["key"].as_str().ok_or(Network)?)
            .bearer_auth(s["access_token"].as_str().ok_or(Network)?)
            .json(body)
            .send()
            .map_err(|_| Network)?;
        if response.status().as_u16() == 401 {
            return Err(Expired);
        }
        if !response.status().is_success() {
            return Err(Network);
        }
        let mut text = String::new();
        response
            .take(4_000_001)
            .read_to_string(&mut text)
            .map_err(|_| Network)?;
        if text.len() > 4_000_000 {
            return Err(Network);
        }
        Ok(text)
    };
    let index = step(raw, p, "cloudIndex", "", 0).ok_or(Network)?;
    let delta = rpc("rustyday_delta", &index)?;
    if delta.trim() == "null" || delta.trim().is_empty() {
        return Ok(json!({}));
    }
    let mut out = step(raw, p, "cloudMerge", &delta, 0).ok_or(Network)?;
    if out["changes"].as_array().is_some_and(|a| !a.is_empty()) {
        rpc("rustyday_apply", &json!({"changes":out["changes"].take()}))?;
    }
    Ok(out)
}

pub fn renew(p: &Value, session: &str) -> Result<String, Failure> {
    use Failure::*;
    if !matches(&p.to_string(), session) || session.is_empty() {
        return Err(Network);
    }
    let mut s: Value = serde_json::from_str(session).map_err(|_| Network)?;
    let base = s["url"].as_str().ok_or(Network)?.trim_end_matches('/');
    let response = reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| Network)?
        .post(format!("{base}/auth/v1/token?grant_type=refresh_token"))
        .header("apikey", s["key"].as_str().ok_or(Network)?)
        .json(&json!({"refresh_token":s["refresh_token"].as_str().ok_or(Expired)?}))
        .send()
        .map_err(|_| Network)?;
    if matches!(response.status().as_u16(), 400 | 401 | 403) {
        return Err(Expired);
    }
    if !response.status().is_success() {
        return Err(Network);
    }
    let token: Value = response.json().map_err(|_| Network)?;
    if s["owner"] != format!("{base}/{}", token["user"]["id"].as_str().ok_or(Expired)?) {
        return Err(Expired);
    }
    for key in ["access_token", "refresh_token"] {
        s[key] = json!(token[key].as_str().ok_or(Expired)?);
    }
    Ok(s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn require_same_account() {
        let p = r#"{"owner":"https://abc.supabase.co/uid"}"#;
        assert!(!matches(p, ""));
        assert!(!matches(
            p,
            r#"{"owner":"https://abc.supabase.co/uid","url":"https://abc.supabase.co.evil"}"#
        ));
        assert!(!matches(
            p,
            r#"{"owner":"https://abc.supabase.co/id","url":"https://abc.supabase.co"}"#
        ));
        assert!(matches(
            p,
            r#"{"owner":"https://abc.supabase.co/uid","url":"https://abc.supabase.co"}"#
        ));
        assert!(matches("{}", ""));
    }
    #[test]
    #[ignore = "requires disposable cloud account"]
    fn live_cloud() {
        let session = std::env::var("RD_TEST_CLOUD").unwrap();
        let s: Value = serde_json::from_str(&session).unwrap();
        let p =
            json!({"owner":s["owner"],"kinds":["task","goal","notice","timer","session","log"]});
        let mut raw: Value = serde_json::from_str(&crate::daycore::fixture(1)).unwrap();
        raw["task-0"]["goal"] = json!("course");
        raw["task-0"]["rev"] = json!(10);
        raw["reminder"] = json!({"id":"reminder","parent":"task-0","title":"Synthetic","mod":"tasks","kind":"notice","at":11,"rev":11});
        let session = if s["phase"] == "receive" {
            renew(&p, &session).unwrap()
        } else {
            session
        };
        if s["phase"] == "send" {
            sync(&p, &session, &raw.to_string(), || true).unwrap();
        } else {
            // Offline duplicate from the pre-completion snapshot.
            let duplicate = step(&raw.to_string(), &p, "check", "task-0", 0).unwrap();
            let local = duplicate["update"].as_str().unwrap();
            let snapshot: Value = serde_json::from_str(local).unwrap();
            assert_eq!(snapshot["reminder"]["done"], true);
            assert_eq!(snapshot["credit:task-0:course"]["amount"], 1);
            sync(&p, &session, local, || true).unwrap();
            raw["reminder"]["rev"] = json!(9000000000000u64);
            let out = sync(
                &p,
                &session,
                &json!({"reminder":raw["reminder"]}).to_string(),
                || true,
            )
            .unwrap();
            let db: Value = serde_json::from_str(out["update"].as_str().unwrap()).unwrap();
            assert_eq!(db["task-0"]["done"], true);
            assert_eq!(db["reminder"]["del"], true);
            assert!(db["phone"].is_object());
            assert_eq!(db["credit:task-0:course"]["amount"], 1);
            assert!(db["timer"].is_object());
        }
    }
}

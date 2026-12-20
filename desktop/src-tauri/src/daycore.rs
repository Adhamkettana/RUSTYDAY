use rquickjs::{Context, Function, Runtime};
use serde_json::{json, Value};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const PROGRAM: &str = include_str!("../../dist/daycore.js");
pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn step(raw: &str, prefs: &Value, action: &str, value: &str, page: usize) -> Option<Value> {
    if raw.len() > 3_000_000 {
        return None;
    }
    let req = json!({"action":action,"value":value,"page":page,"now":now(),"seed":uuid::Uuid::new_v4().to_string(),"prefs":prefs});
    let rt = Runtime::new_with_alloc(crate::scratch::Scratch::new()?).ok()?;
    rt.set_memory_limit(32 * 1024 * 1024);
    rt.set_max_stack_size(512 * 1024);
    let started = Instant::now();
    rt.set_interrupt_handler(Some(Box::new(move || {
        started.elapsed() > Duration::from_secs(4)
    })));
    let context = Context::full(&rt).ok()?;
    let reply = context
        .with(|ctx| -> rquickjs::Result<String> {
            ctx.eval::<(), _>(PROGRAM)?;
            let f: Function = ctx.globals().get("rustyDayStep")?;
            f.call((raw, req.to_string()))
        })
        .ok()?;
    serde_json::from_str(&reply).ok()
}

pub fn fixture(n: usize) -> String {
    let t = now();
    let mut db = json!({});
    for (id, name, count) in [("course", "JavaScript", 12), ("study", "Exam revision", 8)] {
        db[id] = json!({"kind":"goal","mod":"courses","id":id,"title":name,"total":count,"unit":"lecture","minutes":40,"due":t+864000000,"at":t,"rev":t});
    }
    for i in 0..n {
        let id = format!("task-{i}");
        db[&id] = json!({"kind":"task","id":id,"title":format!("Review topics {i}"),"minutes":25,"priority":2,"mod":"tasks","rev":t,"at":t});
    }
    db.to_string()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn study_day_and_travel() {
        let rt = Runtime::new_with_alloc(crate::scratch::Scratch::new().unwrap()).unwrap();
        rt.set_memory_limit(32 * 1024 * 1024);
        let engine = Context::full(&rt).unwrap();
        engine.with(|ctx| {
            ctx.eval::<(), _>(PROGRAM).unwrap();
            ctx.eval::<(), _>(include_str!("../../fixtures/daily-check.js"))
                .unwrap();
            let run: Function = ctx.globals().get("checkDayCore").unwrap();
            let reply = run
                .call::<_, String>(("windows",))
                .unwrap_or_else(|_| panic!("Fixture failed: {:?}", ctx.catch()));
            assert_eq!(reply, "passed");
        });
    }
    #[test]
    fn offline_round_trip() {
        let p = json!({"platform":"windows"});
        let mut raw = fixture(13);
        for (action, value) in [
            ("save", "مراجعة 20 min"),
            ("check", "task-0"),
            ("record", "course"),
            ("focusItem", "task-1"),
            ("timer", ""),
        ] {
            let out = step(&raw, &p, action, value, 0).unwrap();
            raw = out["update"].as_str().expect("missing save").to_string();
        }
        let db: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(db["task-0"]["done"], true);
        assert!(db["timer"]["remaining"].as_u64().unwrap() > 0);
        let page = step(&raw, &p, "refresh", "", 1).unwrap();
        assert_eq!(page["view"]["tasks"].as_array().unwrap().len(), 6);
        assert_eq!(page["view"]["goals"].as_array().unwrap().len(), 2);
        let review = step(&raw, &p, "finish", "", 0).unwrap();
        let token = review["review"]["token"].as_str().unwrap();
        let saved = step(&raw, &p, "creditTime", token, 0).unwrap();
        let updated = saved["update"].as_str().unwrap();
        assert_eq!(saved["view"]["breakOffer"], 10);
        let db: Value = serde_json::from_str(updated).unwrap();
        assert_eq!(db["task-1"]["done"], true);
        assert!(step(updated, &p, "creditTime", token, 0)
            .unwrap()
            .get("update")
            .is_none());
    }
    #[test]
    fn scenarios_with_fixed_commitment() {
        let p = json!({"platform":"windows"});
        let mut db: Value = serde_json::from_str(&fixture(0)).unwrap();
        let t = now();
        let plans = step(&db.to_string(), &p, "scenarios", "", 0).unwrap();
        assert_eq!(plans["comparison"].as_array().unwrap().len(), 3);
        assert_eq!(plans["comparison"][2]["risk"], 0);
        db["event"] = json!({"kind":"event","id":"event","mod":"schedule","title":"Travel","at":t,"rev":t,"start":t-1000,"end":t+1209600000u64});
        let blocked = step(&db.to_string(), &p, "scenarios", "", 0).unwrap();
        for plan in blocked["comparison"].as_array().unwrap() {
            assert_eq!(plan["risk"], 2)
        }
        assert!(blocked.get("update").is_none());
        assert!(txt_report(&blocked).contains("No option meets every target"));
        assert!(txt_report(&blocked).contains("Finishes after cutoff"));
        fn txt_report(out: &Value) -> &str {
            out["report"].as_str().unwrap()
        }
    }
}

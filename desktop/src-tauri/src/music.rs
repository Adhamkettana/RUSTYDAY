//! User-initiated, Spotify-only Windows media controls. No song metadata is requested.
use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Sessions;

fn spotify(id: &str) -> bool {
    let key = id.to_ascii_lowercase();
    matches!(
        key.as_str(),
        "spotify.exe" | "spotify" | "spotifyab.spotifymusic_zpdnekdrzrea0!spotify"
    ) || key.ends_with("\\spotify.exe")
}

#[tauri::command]
pub async fn spotify_control(action: String) -> Result<(), String> {
    if !matches!(action.as_str(), "play" | "pause" | "previous" | "next") {
        return Err("Unknown playback control".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let unavailable = |_| "Windows media controls are unavailable.".to_owned();
        let manager = Sessions::RequestAsync()
            .and_then(|op| op.join())
            .map_err(unavailable)?;
        let list = manager.GetSessions().map_err(unavailable)?;
        for index in 0..list.Size().map_err(unavailable)? {
            let Ok(session) = list.GetAt(index) else {
                continue;
            };
            let Ok(id) = session.SourceAppUserModelId() else {
                continue;
            };
            if !spotify(&id.to_string_lossy()) {
                continue;
            }
            let ok = match action.as_str() {
                "play" => session.TryPlayAsync(),
                "pause" => session.TryPauseAsync(),
                "previous" => session.TrySkipPreviousAsync(),
                "next" => session.TrySkipNextAsync(),
                _ => unreachable!(),
            }
            .and_then(|op| op.join())
            .map_err(unavailable)?;
            return if ok {
                Ok(())
            } else {
                Err("Spotify declined this control.".to_owned())
            };
        }
        Err("Start playback in the Spotify desktop app first.".to_owned())
    })
    .await
    .map_err(|_| "The media session ended.".to_owned())?
}
#[cfg(test)]
mod tests {
    #[test]
    fn other_players_are_not_targets() {
        for id in [
            "Spotify.exe",
            "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify",
            r"C:\Apps\Spotify.exe",
        ] {
            assert!(super::spotify(id));
        }
        for id in ["chrome.exe", "FakeSpotify.exe", "Spotify.exe.other", ""] {
            assert!(!super::spotify(id));
        }
    }
}

//! Handwriting for the 생각 펼치기 page (public/think): the recognizer built into Windows.
//! Free, offline, no key. Needs the Korean handwriting feature of Windows.

#[tauri::command]
pub async fn aieb_recognize_ink(strokes: Vec<Vec<(f32, f32)>>) -> Result<String, String> {
    if strokes.len() > 2000 || strokes.iter().map(Vec::len).sum::<usize>() > 100_000 {
        return Err("too-much-ink".into());
    }
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || recognize(strokes))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        Err("unsupported".into())
    }
}

#[cfg(windows)]
fn recognize(strokes: Vec<Vec<(f32, f32)>>) -> Result<String, String> {
    use windows::Foundation::Point;
    use windows::UI::Input::Inking::{
        InkRecognitionTarget, InkRecognizerContainer, InkStrokeBuilder, InkStrokeContainer,
    };
    use windows_collections::IIterable;
    let fail = |e: windows::core::Error| e.to_string();
    let builder = InkStrokeBuilder::new().map_err(fail)?;
    let container = InkStrokeContainer::new().map_err(fail)?;
    for stroke in strokes.into_iter().filter(|s| !s.is_empty()) {
        let points: Vec<Point> = stroke
            .into_iter()
            .map(|(x, y)| Point { X: x, Y: y })
            .collect();
        let points: IIterable<Point> = points.into();
        let stroke = builder.CreateStroke(&points).map_err(fail)?;
        container.AddStroke(&stroke).map_err(fail)?;
    }
    let recognizers = InkRecognizerContainer::new().map_err(fail)?;
    let mut korean = false;
    for recognizer in recognizers.GetRecognizers().map_err(fail)? {
        let name = recognizer.Name().map_err(fail)?.to_string();
        if name.contains("Korean") || name.contains("한글") || name.contains("한국어") {
            recognizers
                .SetDefaultRecognizer(&recognizer)
                .map_err(fail)?;
            korean = true;
            break;
        }
    }
    if !korean {
        return Err("no-korean-recognizer".into());
    }
    let results = recognizers
        .RecognizeAsync(&container, InkRecognitionTarget::All)
        .map_err(fail)?
        .get()
        .map_err(fail)?;
    let mut words = Vec::new();
    for result in results {
        let candidates = result.GetTextCandidates().map_err(fail)?;
        if candidates.Size().map_err(fail)? > 0 {
            words.push(candidates.GetAt(0).map_err(fail)?.to_string());
        }
    }
    Ok(words.join(" "))
}

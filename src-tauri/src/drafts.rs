//! Draft storage: small JSON files in the app's data folder that hold unsaved
//! work so it survives closing the app, a crash or a power cut.
//!
//! The frontend decides what goes in them; this module only stores named files
//! safely. Names are restricted so a draft can never be written outside the
//! drafts folder.

use crate::files::{atomic_write, FileError};
use serde::Serialize;
use std::fs;
use std::path::Path;

/// A single draft is refused beyond this size rather than filling the disk.
pub const MAX_DRAFT_BYTES: usize = 96 * 1024 * 1024;

#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DraftFile {
    pub name: String,
    pub content: String,
}

/// Only plain `name.json` files: letters, digits, `-` and `_`.
pub fn valid_name(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".json") else {
        return false;
    };
    !stem.is_empty()
        && stem.len() <= 96
        && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn checked(name: &str) -> Result<(), FileError> {
    if valid_name(name) {
        Ok(())
    } else {
        Err(FileError::new("invalidData", format!("{name} is not a valid draft name.")))
    }
}

pub fn write(dir: &Path, name: &str, content: &str) -> Result<(), FileError> {
    checked(name)?;
    if content.len() > MAX_DRAFT_BYTES {
        return Err(FileError::new("tooLarge", "This document is too large to keep as a draft."));
    }
    fs::create_dir_all(dir).map_err(|e| FileError::new("io", format!("{}: {e}", dir.display())))?;
    atomic_write(&dir.join(name), content.as_bytes())
}

/// Every readable draft in the folder. Unreadable or foreign files are skipped,
/// and temporary files left by an interrupted write are cleaned up.
pub fn read_all(dir: &Path) -> Vec<DraftFile> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut drafts = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.ends_with(".flowora-tmp") {
            let _ = fs::remove_file(entry.path());
            continue;
        }
        if !valid_name(&name) {
            continue;
        }
        if let Ok(content) = fs::read_to_string(entry.path()) {
            drafts.push(DraftFile { name, content });
        }
    }
    drafts.sort_by(|a, b| a.name.cmp(&b.name));
    drafts
}

pub fn remove(dir: &Path, name: &str) -> Result<(), FileError> {
    checked(name)?;
    match fs::remove_file(dir.join(name)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(FileError::new("io", format!("{name}: {e}"))),
    }
}

/// Removes every draft. Anything else in the folder is left alone.
pub fn clear(dir: &Path) -> Result<(), FileError> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(());
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if valid_name(&name) || name.ends_with(".flowora-tmp") {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn scratch(name: &str) -> PathBuf {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("flowora-drafts-{name}-{stamp}"))
    }

    #[test]
    fn accepts_only_safe_names() {
        assert!(valid_name("session.json"));
        assert!(valid_name("doc-d1abc_2.json"));
        for bad in ["", ".json", "session", "a.txt", "../x.json", "a/b.json", "a\\b.json", "c:evil.json", "a b.json", "x..json"] {
            assert!(!valid_name(bad), "{bad} should be rejected");
        }
    }

    #[test]
    fn writes_reads_and_replaces_drafts() {
        let dir = scratch("roundtrip");
        write(&dir, "session.json", "{\"v\":1}").unwrap();
        write(&dir, "doc-a.json", "first").unwrap();
        write(&dir, "doc-a.json", "second ✓").unwrap();
        let all = read_all(&dir);
        assert_eq!(all.len(), 2);
        assert_eq!(all[0], DraftFile { name: "doc-a.json".into(), content: "second ✓".into() });
        assert_eq!(all[1].name, "session.json");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_to_write_outside_the_drafts_folder() {
        let dir = scratch("escape");
        let err = write(&dir, "..\\..\\evil.json", "x").err().unwrap();
        assert_eq!(err.kind, "invalidData");
        assert!(remove(&dir, "../session.json").is_err());
        assert!(!dir.exists());
    }

    #[test]
    fn removing_is_safe_to_repeat() {
        let dir = scratch("remove");
        write(&dir, "doc-a.json", "x").unwrap();
        remove(&dir, "doc-a.json").unwrap();
        remove(&dir, "doc-a.json").unwrap();
        assert!(read_all(&dir).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn clear_removes_drafts_and_leftovers_but_nothing_else() {
        let dir = scratch("clear");
        write(&dir, "session.json", "{}").unwrap();
        write(&dir, "doc-a.json", "x").unwrap();
        fs::write(dir.join(".doc-a.json.1-2.flowora-tmp"), "partial").unwrap();
        fs::write(dir.join("keep.txt"), "not ours").unwrap();
        clear(&dir).unwrap();
        let left: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(left, vec![std::ffi::OsString::from("keep.txt")]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reading_skips_foreign_files_and_cleans_interrupted_writes() {
        let dir = scratch("skip");
        write(&dir, "doc-a.json", "ok").unwrap();
        fs::write(dir.join("notes.txt"), "ignore me").unwrap();
        fs::write(dir.join(".doc-b.json.9-9.flowora-tmp"), "half").unwrap();
        fs::write(dir.join("bad.json"), [0xff, 0xfe, 0x00]).unwrap();
        let all = read_all(&dir);
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].name, "doc-a.json");
        assert!(!dir.join(".doc-b.json.9-9.flowora-tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_missing_folder_reads_as_empty() {
        let dir = scratch("missing");
        assert!(read_all(&dir).is_empty());
        clear(&dir).unwrap();
    }
}

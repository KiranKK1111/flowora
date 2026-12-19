//! File operations: decoding, encoding and safe (atomic) writes.
//!
//! Everything here is plain Rust with no Tauri types so it can be unit tested
//! directly. The command layer in `lib.rs` is a thin wrapper around it.

use encoding_rs::WINDOWS_1252;
use serde::Serialize;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Files larger than this are refused instead of freezing the editor.
pub const MAX_TEXT_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TextFile {
    pub path: String,
    /// Content with line endings normalised to `\n`.
    pub content: String,
    /// `utf-8`, `utf-16le`, `utf-16be` or `windows-1252`.
    pub encoding: String,
    pub bom: bool,
    /// `lf` or `crlf` — the dominant line ending found on disk.
    pub eol: String,
    pub size: u64,
}

#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub encoding: String,
    pub bom: bool,
    pub size: u64,
}

#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileError {
    /// Machine readable: `notFound`, `permissionDenied`, `tooLarge`, `binary`,
    /// `invalidData` or `io`.
    pub kind: String,
    pub message: String,
}

impl FileError {
    pub fn new(kind: &str, message: impl Into<String>) -> Self {
        Self { kind: kind.to_string(), message: message.into() }
    }

    fn from_io(err: io::Error, path: &Path) -> Self {
        let name = path.display();
        match err.kind() {
            io::ErrorKind::NotFound => Self::new("notFound", format!("{name} no longer exists.")),
            io::ErrorKind::PermissionDenied => Self::new(
                "permissionDenied",
                format!("FlowOra does not have permission to access {name}."),
            ),
            _ => Self::new("io", format!("{name}: {err}")),
        }
    }
}

pub struct Decoded {
    pub content: String,
    pub encoding: &'static str,
    pub bom: bool,
    pub eol: &'static str,
}

fn decode_utf16(bytes: &[u8], little_endian: bool) -> Result<String, FileError> {
    if bytes.len() % 2 != 0 {
        return Err(FileError::new("invalidData", "The file is not valid UTF-16 text."));
    }
    let units = bytes.chunks_exact(2).map(|pair| {
        if little_endian {
            u16::from_le_bytes([pair[0], pair[1]])
        } else {
            u16::from_be_bytes([pair[0], pair[1]])
        }
    });
    char::decode_utf16(units)
        .collect::<Result<String, _>>()
        .map_err(|_| FileError::new("invalidData", "The file is not valid UTF-16 text."))
}

/// Normalises `\r\n` and lone `\r` to `\n` and reports the dominant ending.
fn normalize_eol(text: String) -> (String, &'static str) {
    if !text.contains('\r') {
        return (text, "lf");
    }
    let crlf = text.matches("\r\n").count();
    let lf_total = text.matches('\n').count();
    let eol = if crlf * 2 >= lf_total.max(1) { "crlf" } else { "lf" };
    (text.replace("\r\n", "\n").replace('\r', "\n"), eol)
}

/// Turns raw bytes into text, detecting the encoding from a BOM or content.
pub fn decode_text(bytes: &[u8]) -> Result<Decoded, FileError> {
    let (raw, encoding, bom) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let text = std::str::from_utf8(&bytes[3..])
            .map_err(|_| FileError::new("invalidData", "The file is not valid UTF-8 text."))?;
        (text.to_string(), "utf-8", true)
    } else if bytes.starts_with(&[0xFF, 0xFE]) {
        (decode_utf16(&bytes[2..], true)?, "utf-16le", true)
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        (decode_utf16(&bytes[2..], false)?, "utf-16be", true)
    } else {
        let probe = &bytes[..bytes.len().min(8192)];
        if probe.contains(&0) {
            return Err(FileError::new(
                "binary",
                "This looks like a binary file. FlowOra opens text-based files only.",
            ));
        }
        match std::str::from_utf8(bytes) {
            Ok(text) => (text.to_string(), "utf-8", false),
            Err(_) => {
                let (text, _, _) = WINDOWS_1252.decode(bytes);
                (text.into_owned(), "windows-1252", false)
            }
        }
    };
    let (content, eol) = normalize_eol(raw);
    Ok(Decoded { content, encoding, bom, eol })
}

/// Turns editor text (always `\n`) back into bytes for the given encoding.
/// Returns the bytes together with the encoding that was actually used: text
/// that cannot be represented in a legacy code page is written as UTF-8
/// rather than silently losing characters.
pub fn encode_text(content: &str, encoding: &str, bom: bool, eol: &str) -> (Vec<u8>, String, bool) {
    let normalized = content.replace("\r\n", "\n");
    let text = if eol == "crlf" { normalized.replace('\n', "\r\n") } else { normalized };
    match encoding {
        "utf-16le" | "utf-16be" => {
            let le = encoding == "utf-16le";
            let mut out = Vec::with_capacity(text.len() * 2 + 2);
            out.extend_from_slice(if le { &[0xFF, 0xFE] } else { &[0xFE, 0xFF] });
            for unit in text.encode_utf16() {
                out.extend_from_slice(&if le { unit.to_le_bytes() } else { unit.to_be_bytes() });
            }
            (out, encoding.to_string(), true)
        }
        "windows-1252" => {
            let (bytes, _, had_unmappable) = WINDOWS_1252.encode(&text);
            if had_unmappable {
                (text.into_bytes(), "utf-8".to_string(), false)
            } else {
                (bytes.into_owned(), "windows-1252".to_string(), false)
            }
        }
        _ => {
            let mut out = Vec::with_capacity(text.len() + 3);
            if bom {
                out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            }
            out.extend_from_slice(text.as_bytes());
            (out, "utf-8".to_string(), bom)
        }
    }
}

pub fn read_text(path: &Path) -> Result<TextFile, FileError> {
    let meta = fs::metadata(path).map_err(|e| FileError::from_io(e, path))?;
    if meta.is_dir() {
        return Err(FileError::new("invalidData", format!("{} is a folder.", path.display())));
    }
    if meta.len() > MAX_TEXT_BYTES {
        return Err(FileError::new(
            "tooLarge",
            format!(
                "{} is {} MB. FlowOra opens text files up to {} MB.",
                path.display(),
                meta.len() / (1024 * 1024),
                MAX_TEXT_BYTES / (1024 * 1024)
            ),
        ));
    }
    let bytes = fs::read(path).map_err(|e| FileError::from_io(e, path))?;
    let decoded = decode_text(&bytes)?;
    Ok(TextFile {
        path: path.to_string_lossy().into_owned(),
        content: decoded.content,
        encoding: decoded.encoding.to_string(),
        bom: decoded.bom,
        eol: decoded.eol.to_string(),
        size: bytes.len() as u64,
    })
}

fn temp_sibling(path: &Path) -> PathBuf {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let tmp = format!(".{name}.{}-{stamp}.flowora-tmp", std::process::id());
    path.with_file_name(tmp)
}

/// Writes `bytes` to `path` without ever leaving a half-written file behind.
///
/// The data goes to a temporary sibling first, is flushed to disk, and then
/// replaces the target in a single rename. If the folder does not allow new
/// files (but the target itself is writable) the write falls back to an
/// in-place overwrite.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), FileError> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            return Err(FileError::new(
                "notFound",
                format!("The folder {} does not exist.", parent.display()),
            ));
        }
    }
    if let Ok(meta) = fs::metadata(path) {
        if meta.permissions().readonly() {
            return Err(FileError::new(
                "permissionDenied",
                format!("{} is read-only.", path.display()),
            ));
        }
    }

    let tmp = temp_sibling(path);
    let staged = (|| -> io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()
    })();

    match staged {
        Ok(()) => fs::rename(&tmp, path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            FileError::from_io(e, path)
        }),
        Err(e) if e.kind() == io::ErrorKind::PermissionDenied && path.exists() => {
            let _ = fs::remove_file(&tmp);
            fs::write(path, bytes).map_err(|e| FileError::from_io(e, path))
        }
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            Err(FileError::from_io(e, path))
        }
    }
}

pub fn write_text(
    path: &Path,
    content: &str,
    encoding: &str,
    bom: bool,
    eol: &str,
) -> Result<SaveResult, FileError> {
    let (bytes, used_encoding, used_bom) = encode_text(content, encoding, bom, eol);
    atomic_write(path, &bytes)?;
    Ok(SaveResult { encoding: used_encoding, bom: used_bom, size: bytes.len() as u64 })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let stamp = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("flowora-test-{name}-{stamp}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn decodes_plain_utf8_with_lf() {
        let d = decode_text("héllo\nwörld\n".as_bytes()).unwrap();
        assert_eq!(d.content, "héllo\nwörld\n");
        assert_eq!((d.encoding, d.bom, d.eol), ("utf-8", false, "lf"));
    }

    #[test]
    fn detects_crlf_and_normalises() {
        let d = decode_text(b"a\r\nb\r\nc").unwrap();
        assert_eq!(d.content, "a\nb\nc");
        assert_eq!(d.eol, "crlf");
    }

    #[test]
    fn detects_utf8_bom() {
        let d = decode_text(&[0xEF, 0xBB, 0xBF, b'h', b'i']).unwrap();
        assert_eq!((d.content.as_str(), d.encoding, d.bom), ("hi", "utf-8", true));
    }

    #[test]
    fn decodes_utf16_both_endians() {
        let (le, _, _) = encode_text("Zażółć 🙂\n", "utf-16le", true, "lf");
        let (be, _, _) = encode_text("Zażółć 🙂\n", "utf-16be", true, "lf");
        let d_le = decode_text(&le).unwrap();
        let d_be = decode_text(&be).unwrap();
        assert_eq!(d_le.content, "Zażółć 🙂\n");
        assert_eq!(d_le.encoding, "utf-16le");
        assert_eq!(d_be.content, "Zażółć 🙂\n");
        assert_eq!(d_be.encoding, "utf-16be");
    }

    #[test]
    fn falls_back_to_windows_1252() {
        // "café" in Windows-1252: é = 0xE9, which is invalid as UTF-8 here.
        let d = decode_text(&[b'c', b'a', b'f', 0xE9]).unwrap();
        assert_eq!((d.content.as_str(), d.encoding), ("café", "windows-1252"));
    }

    #[test]
    fn rejects_binary_data() {
        let err = decode_text(&[0x89, b'P', b'N', b'G', 0, 0, 0, 13]).err().unwrap();
        assert_eq!(err.kind, "binary");
    }

    #[test]
    fn encode_round_trips_bytes_exactly() {
        let original: &[u8] = b"\xEF\xBB\xBFline one\r\nline two\r\n";
        let d = decode_text(original).unwrap();
        let (bytes, enc, bom) = encode_text(&d.content, d.encoding, d.bom, d.eol);
        assert_eq!(bytes, original);
        assert_eq!((enc.as_str(), bom), ("utf-8", true));
    }

    #[test]
    fn legacy_encoding_upgrades_when_text_does_not_fit() {
        let (bytes, enc, _) = encode_text("naïve ✓", "windows-1252", false, "lf");
        assert_eq!(enc, "utf-8");
        assert_eq!(bytes, "naïve ✓".as_bytes());
        let (bytes, enc, _) = encode_text("naïve", "windows-1252", false, "lf");
        assert_eq!(enc, "windows-1252");
        assert_eq!(bytes, vec![b'n', b'a', 0xEF, b'v', b'e']);
    }

    #[test]
    fn write_then_read_preserves_content_and_format() {
        let dir = scratch("roundtrip");
        let path = dir.join("notes.txt");
        write_text(&path, "one\ntwo\n", "utf-8", false, "crlf").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"one\r\ntwo\r\n");
        let file = read_text(&path).unwrap();
        assert_eq!(file.content, "one\ntwo\n");
        assert_eq!((file.encoding.as_str(), file.eol.as_str(), file.bom), ("utf-8", "crlf", false));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn atomic_write_replaces_existing_file_and_leaves_no_temp_files() {
        let dir = scratch("atomic");
        let path = dir.join("main.rs");
        fs::write(&path, "old").unwrap();
        atomic_write(&path, b"new contents").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "new contents");
        let leftovers: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(leftovers.len(), 1, "unexpected files: {leftovers:?}");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn missing_file_reports_not_found() {
        let dir = scratch("missing");
        let err = read_text(&dir.join("nope.txt")).err().unwrap();
        assert_eq!(err.kind, "notFound");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn writing_into_a_missing_folder_fails_cleanly() {
        let dir = scratch("nofolder");
        let err = atomic_write(&dir.join("gone").join("a.txt"), b"x").err().unwrap();
        assert_eq!(err.kind, "notFound");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn read_only_files_are_never_overwritten() {
        let dir = scratch("readonly");
        let path = dir.join("locked.txt");
        fs::write(&path, "keep me").unwrap();
        let mut perms = fs::metadata(&path).unwrap().permissions();
        perms.set_readonly(true);
        fs::set_permissions(&path, perms).unwrap();

        let err = atomic_write(&path, b"overwritten").err().unwrap();
        assert_eq!(err.kind, "permissionDenied");
        assert_eq!(fs::read_to_string(&path).unwrap(), "keep me");

        let mut perms = fs::metadata(&path).unwrap().permissions();
        #[allow(clippy::permissions_set_readonly_false)]
        perms.set_readonly(false);
        fs::set_permissions(&path, perms).unwrap();
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn directories_are_not_opened_as_files() {
        let dir = scratch("dir");
        let err = read_text(&dir).err().unwrap();
        assert_eq!(err.kind, "invalidData");
        fs::remove_dir_all(dir).unwrap();
    }
}

use std::path::{Component, Path, PathBuf};

/// Lexically normalize a path without touching the filesystem.
/// Resolves `.` and `..` components so that `data/../evil` cannot escape.
pub fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// True when `candidate` is `base` or lives below it (after normalization).
pub fn is_within(base: &Path, candidate: &Path) -> bool {
    normalize(candidate).starts_with(normalize(base))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_collapses_dot_segments() {
        assert_eq!(
            normalize(Path::new(r"C:\data\library\..\cache")),
            PathBuf::from(r"C:\data\cache")
        );
        assert_eq!(
            normalize(Path::new(r"C:\data\.\books\book_1")),
            PathBuf::from(r"C:\data\books\book_1")
        );
    }

    #[test]
    fn normalize_removes_escapes() {
        let data = Path::new(r"C:\data\library");
        assert!(!is_within(
            data,
            Path::new(r"C:\data\library\..\..\Windows\system32")
        ));
        assert!(is_within(data, Path::new(r"C:\data\library\books\book_1")));
        assert!(is_within(data, data));
    }

    #[test]
    fn normalize_keeps_forward_slashes_equivalent() {
        let a = normalize(Path::new(r"C:\data\library\books"));
        let b = normalize(Path::new("C:/data/library/books"));
        assert_eq!(a, b);
    }
}

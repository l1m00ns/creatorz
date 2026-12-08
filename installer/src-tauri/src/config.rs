//! ─────────────────────────────────────────────────────────────────────────────
//!  Configure the installer here: paste the release asset URL and the file name.
//!  Everything else (download, progress, silent install, shortcuts) is automatic.
//! ─────────────────────────────────────────────────────────────────────────────

/// Direct download URL of the .msi (a GitHub release asset works as-is).
pub const RELEASE_URL: &str =
    "https://github.com/l1m00ns/creatorz/releases/download/v2.0.1/Creatorz_2.0.1_x64_en-US.msi";

/// File name of the asset above. Used for the temporary download.
pub const MSI_FILE: &str = "Creatorz_2.0.1_x64_en-US.msi";

/// Optional SHA-256 of the .msi. Leave empty to skip verification.
pub const SHA256: &str = "";

/// Product metadata shown in the window.
pub const APP_NAME: &str = "Creatorz";
pub const APP_VERSION: &str = "2.0.1";
pub const APP_EXE: &str = "Creatorz.exe";

/// Where the release page opens from the "What's new" link.
pub const RELEASE_PAGE: &str = "https://github.com/l1m00ns/creatorz/releases";

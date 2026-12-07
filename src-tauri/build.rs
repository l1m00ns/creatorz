fn main() {
    println!("cargo:rerun-if-changed=../skills");
    tauri_build::build()
}

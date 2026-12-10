mod agent;
mod auth;
mod bridge;
mod bridges;
mod freebuff;
mod github;
mod library;
mod mcp;
mod net;
mod providers;
mod storage;
mod studio;

pub use mcp::run_mcp_server;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(agent::AgentState::default())
        .manage(library::LibraryState::default())
        .manage(freebuff::FreebuffState::default())
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = storage::data_dir(&handle)?;
            studio::manage(&handle, &data_dir);
            let bridge = bridge::start(handle, &data_dir)?;
            app.manage(bridge);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bridge::bridge_info,
            bridge::bridge_respond,
            providers::detect_providers,
            providers::open_login_terminal,
            providers::install_mcp,
            providers::local_models,
            freebuff::freebuff_login_start,
            freebuff::freebuff_login_poll,
            freebuff::freebuff_me,
            freebuff::freebuff_logout,
            freebuff::freebuff_session,
            freebuff::freebuff_session_end,
            auth::discord_login,
            auth::discord_logout,
            github::github_device_start,
            github::github_device_poll,
            github::github_user,
            github::github_repos,
            github::github_push_files,
            github::github_latest_release,
            github::github_download_asset,
            github::github_install_downloaded,
            bridges::bridges_status,
            bridges::bridge_apply,
            bridges::bridge_remove,
            bridges::bridge_reveal,
            bridges::open_external,
            agent::agent_start,
            agent::agent_cancel,
            storage::settings_load,
            storage::settings_save,
            storage::projects_list,
            storage::project_load,
            storage::project_save,
            storage::project_delete,
            storage::write_files,
            storage::read_file_base64,
            storage::app_paths,
            storage::open_path,
            storage::reveal_path,
            storage::clear_workspaces,
            storage::conversations_list,
            storage::conversation_load,
            storage::conversation_save,
            storage::conversation_delete,
            net::http_request,
            net::fetch_image,
            net::read_env_keys,
            studio::studio_status,
            studio::studio_new_code,
            studio::studio_disconnect,
            studio::studio_send,
            studio::studio_install_plugin,
            studio::roblox_upload_asset,
            studio::roblox_cloud_request,
            studio::studio_capture_window,
            studio::studio_live_start,
            studio::studio_live_stop,
            library::vault_info,
            library::vault_download,
            library::vault_cancel,
            library::vault_extract,
            library::vault_skills,
            library::vault_remove,
            library::pack_import,
            library::packs_list,
            library::pack_delete,
            library::pack_audio_path,
            library::notes_list,
            library::notes_save,
            library::picturz_save,
            library::picturz_list,
            library::picturz_delete,
            library::read_audio_base64,
            library::forgegui_request,
            library::forgegui_download,
            library::custom_skill_import_folder,
            library::custom_skill_import_zip,
            library::custom_skills_list,
            library::custom_skill_delete,
            library::custom_skill_read,
            library::vault_skill_read,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Creatorz");
}

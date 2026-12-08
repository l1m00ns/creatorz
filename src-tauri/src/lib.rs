mod agent;
mod auth;
mod bridge;
mod bridges;
mod github;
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
            auth::discord_login,
            auth::discord_logout,
            github::github_device_start,
            github::github_device_poll,
            github::github_user,
            github::github_repos,
            github::github_push_files,
            github::github_latest_release,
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
            studio::studio_capture_window,
            studio::studio_live_start,
            studio::studio_live_stop,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Creatorz");
}

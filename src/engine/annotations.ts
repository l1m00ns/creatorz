const READ_ONLY = new Set(["get_scene", "get_context", "ask_user", "get_slice", "get_voxels", "get_animation", "render_views", "validate_asset", "analyze_model", "get_section", "list_sounds", "render_sound", "list_effects", "render_effect", "studio_info", "studio_explore", "studio_search", "studio_grep", "studio_inspect", "studio_read_script", "studio_output", "studio_screenshot", "studio_stop_playtest", "i18n_audit"]);
const COSMETIC = new Set(["log_progress", "focus_camera", "preview_animation", "checkpoint", "studio_select", "studio_camera"]);

/** Transaction flags are not permission hints: undo and export also have side effects. */
export function toolAnnotations(name: string) {
  const readOnlyHint = READ_ONLY.has(name);
  return {
    readOnlyHint,
    destructiveHint: !readOnlyHint && !COSMETIC.has(name),
    idempotentHint: readOnlyHint || COSMETIC.has(name) || name === "set_project_info",
    openWorldHint: name === "export_asset" || name.startsWith("studio_") || name === "send_to_studio",
  };
}

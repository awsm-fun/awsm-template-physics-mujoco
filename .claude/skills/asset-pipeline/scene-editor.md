# Working in the scene editor

(In a Claude Code cloud session, the `cloud-rendering` skill says how to start it and call its tools.)

The renderer's own guides are the reference. Read the first before you build a scene:
[building scenes](https://github.com/awsm-fun/awsm-renderer/blob/main/docs/AGENT_GUIDE.md),
[assets](https://github.com/awsm-fun/awsm-renderer/blob/main/docs/ASSET_WORKFLOWS.md),
[every tool](https://github.com/awsm-fun/awsm-renderer/blob/main/docs/MCP.md).

## Is it really there?

A port that answers isn't an editor. In this order:

1. `pairing_status`: a tab is attached.
2. `get_snapshot`: it holds the scene you expect. If it holds someone else's, stop.
3. `screenshot_scene`: you can see it.

## After every change

`wait_render_settled`, then a screenshot, and open it. Earlier, you see a half-finished
frame. `get_console_logs` when something is odd.

## Trying out a model

1. Serve its folder, with CORS allowed. The editor fetches files by URL:
   `http-server <folder> --cors -p 9002`, or any other server that can do that.
2. `new_project` for a clean scene (save the open one first), then `import_model_from_url`.
3. `get_last_import_report`: the nodes, materials and animations you expect.
4. `get_node_bounds`: the size in metres, the right way up.
5. Frame it with `set_camera_orbit`, settle, screenshot.
6. Now change something you can see, such as a light's colour, settle, and take another. If the
   picture is the same, you are looking at the wrong tab, or at an old one.

That last screenshot is the evidence for `python3 tools/art/art.py record <run> runtime`.

## While building

- Files come in by URL. 1 unit is 1 metre, +Y is up.
- `get_material_contract` before writing a shader, `get_material_diagnostics` after. A black
  mesh usually means it didn't compile.
- The app finds nodes by name. Give them clear names, and change one only together with
  the code that uses it.
- `purge_unused` before exporting; `get_memory_stats` shows what it costs.

## A blank picture

| Check | How |
| --- | --- |
| Is there anything? | `get_snapshot`, and whether it is hidden |
| Is the camera on it? | `get_node_bounds`, then `set_camera_orbit` |
| Is there light? | `set_environment`, or a directional light |
| Did it finish? | `wait_render_settled`; files that failed show in `get_console_logs` |
| Did a shader break? | `get_material_diagnostics` |
| Is the tab drawing? | A hidden tab may stop. Bring it to the front |

If the editor won't come up but the app does, test in the app. If WebGPU doesn't work here at
all, do the Blender part, and leave the check in the renderer as pending. A picture from Blender or another
viewer doesn't replace it.

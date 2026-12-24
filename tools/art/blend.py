"""The part of the art tools that runs inside Blender. Use tools/art/art.py, which
starts Blender with this script and a job as JSON after `--`:

    blender --background --factory-startup --disable-autoexec \
        --python-exit-code 1 --python tools/art/blend.py -- '<job>'

It renders on the CPU (Cycles) and needs no window, so it works in a cloud
session as well. Every job writes a JSON answer to `job["answer"]`.
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

# Where the camera sits, seen from the subject: Blender's front is -Y, up is +Z.
VIEWS = {
    "front": (0.0, -1.0, 0.12),
    "side": (1.0, 0.0, 0.12),
    "rear": (0.0, 1.0, 0.12),
    "three-quarter": (0.75, -0.9, 0.5),
    "top": (0.0, -0.02, 1.0),
}


def open_file(path):
    if path.endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=path, load_ui=False)
    elif path.endswith((".glb", ".gltf")):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        raise ValueError("can only open .blend, .glb and .gltf files")


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]


def bounds(objects):
    """The corners of the box around the objects as they are drawn, modifiers included."""
    graph = bpy.context.evaluated_depsgraph_get()
    points = [
        o.matrix_world @ v.co
        for o in (o.evaluated_get(graph) for o in objects)
        for v in o.data.vertices
    ]
    if not points:
        raise ValueError("nothing to look at: the file has no visible mesh")
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    return low, high


def inspect():
    graph = bpy.context.evaluated_depsgraph_get()
    found = {"objects": [], "materials": [], "images": [], "warnings": []}
    total = 0
    used = set()
    for o in meshes():
        e = o.evaluated_get(graph)
        mesh = e.to_mesh()
        mesh.calc_loop_triangles()
        count = len(mesh.loop_triangles)
        total += count
        co = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get("co", co)
        if not np.isfinite(co).all():
            found["warnings"].append(f"{o.name}: has a vertex that is not a number")
        if count == 0:
            found["warnings"].append(f"{o.name}: has no triangles")
        if o.matrix_world.determinant() < 0:
            found["warnings"].append(f"{o.name}: is mirrored (negative scale); fine if meant")
        names = [s.material.name for s in o.material_slots if s.material]
        if not names:
            found["warnings"].append(f"{o.name}: has no material")
        used.update(names)
        found["objects"].append(
            {
                "name": o.name,
                "parent": o.parent.name if o.parent else None,
                "triangles": count,
                "materials": names,
                "origin": [round(v, 4) for v in o.matrix_world.translation],
                "scale": [round(v, 4) for v in o.matrix_world.to_scale()],
                "uv_maps": len(o.data.uv_layers),
            }
        )
        e.to_mesh_clear()
    for image in bpy.data.images:
        if image.type != "IMAGE":
            continue
        found["images"].append({"name": image.name, "size": list(image.size)})
        if not image.packed_file and not image.has_data and not os.path.exists(bpy.path.abspath(image.filepath)):
            found["warnings"].append(f"{image.name}: the image file is missing")
    if meshes():
        low, high = bounds(meshes())
        found["size"] = [round(v, 4) for v in high - low]
        found["low"], found["high"] = [round(v, 4) for v in low], [round(v, 4) for v in high]
    else:
        found["warnings"].append("there is no visible mesh")
    found["triangles"] = total
    found["materials"] = sorted(used)
    found["animations"] = sorted(a.name for a in bpy.data.actions)
    found["bones"] = sum(len(o.data.bones) for o in bpy.context.scene.objects if o.type == "ARMATURE")
    return found


def emission(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree
    nodes.nodes.clear()
    light = nodes.nodes.new("ShaderNodeEmission")
    light.inputs["Color"].default_value = (*color, 1)
    out = nodes.nodes.new("ShaderNodeOutputMaterial")
    nodes.links.new(light.outputs[0], out.inputs["Surface"])
    return material


def render_views(job):
    """The same camera, light and exposure every time, so that versions compare."""
    scene = bpy.context.scene
    size, samples = job["size"], job["samples"]
    for o in list(scene.objects):
        if o.type in {"LIGHT", "CAMERA"}:
            o.hide_render = True
    low, high = Vector(job["low"]), Vector(job["high"])
    centre = (low + high) / 2
    radius = max((high - low).length / 2, 1e-4)

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.seed = 0
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0
    # Blender otherwise writes this computer's folder paths into every picture.
    for name in dir(scene.render):
        if name.startswith("use_stamp"):
            setattr(scene.render, name, False)

    world = bpy.data.worlds.new("Preview")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.34, 0.37, 1)
    scene.world = world
    sun = bpy.data.objects.new("Preview sun", bpy.data.lights.new("Preview sun", "SUN"))
    sun.data.energy = 3
    sun.data.angle = 0.1
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    scene.collection.objects.link(sun)

    camera = bpy.data.objects.new("Preview camera", bpy.data.cameras.new("Preview camera"))
    camera.data.angle = math.radians(35)
    camera.data.clip_start = radius / 100
    camera.data.clip_end = radius * 100
    scene.collection.objects.link(camera)
    scene.camera = camera

    label = bpy.data.objects.new("Preview label", bpy.data.curves.new("Preview label", "FONT"))
    label.data.materials.append(emission("Preview label", (0.01, 0.01, 0.01)))
    label.visible_shadow = label.visible_diffuse = label.visible_glossy = False
    label.parent = camera
    reach = radius / 10
    half = math.tan(camera.data.angle / 2) * reach
    label.location = (-half * 0.95, half * 0.87, -reach)
    label.data.size = half * 0.13
    scene.collection.objects.link(label)

    made = []
    for name in job["views"]:
        direction = Vector(VIEWS[name]).normalized()
        distance = radius / math.sin(camera.data.angle / 2) * 1.12
        camera.location = centre + direction * distance
        camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
        label.data.body = name
        file = os.path.join(job["folder"], f"{name}.png")
        scene.render.filepath = file
        bpy.ops.render.render(write_still=True)
        made.append(file)
    return made


def pixels(file):
    image = bpy.data.images.load(file)
    width, height = image.size
    data = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(height, width, 4)


def save_picture(data, file):
    height, width, _ = data.shape
    image = bpy.data.images.new("Sheet", width, height)
    image.pixels.foreach_set(data.astype(np.float32).ravel())
    image.filepath_raw = file
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


def sheet(files, file, small):
    """All views in a row, and below them the same views as small as they are used."""
    big = [pixels(f) for f in files]
    side = big[0].shape[0]
    step = max(1, side // small)
    tiny = [b[: side // step * step, : side // step * step].reshape(side // step, step, side // step, step, 4).mean(axis=(1, 3)) for b in big]
    row = np.concatenate(big, axis=1)
    strip = np.full((tiny[0].shape[0] + 16, row.shape[1], 4), (0.62, 0.62, 0.62, 1), dtype=np.float32)
    for i, t in enumerate(tiny):
        x = i * side + (side - t.shape[1]) // 2
        strip[8 : 8 + t.shape[0], x : x + t.shape[1]] = t
    save_picture(np.concatenate([strip, row], axis=0), file)
    # A blank picture is a failed render, not a dark subject.
    return [round(float(b[..., :3].std()), 4) for b in big]


def surface(name, color, roughness, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return material


def beacon(gap):
    """The test subject: a tilted mast on a broad base, with an arrow to +X.
    Nothing about it is symmetric, so a mirrored or turned export shows."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body = surface("Beacon body", (0.05, 0.13, 0.2), 0.75)
    signal = surface("Beacon signal", (0.95, 0.42, 0.04), 0.35)

    def add(name, material, parent=None):
        o = bpy.context.object
        o.name = o.data.name = name
        o.data.materials.append(material)
        if parent:
            o.parent = parent
        return o

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.6, depth=0.3, location=(0, 0, 0.15))
    base = add("Base", body)
    bevel = base.modifiers.new("Bevel", "BEVEL")
    bevel.width, bevel.segments = 0.05, 2
    height = 1.5
    tilt = math.radians(12)
    foot = Vector((0, 0, 0.3))
    along = Vector((math.sin(tilt), 0, math.cos(tilt)))
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.07, depth=height, location=foot + along * height / 2, rotation=(0, tilt, 0))
    add("Mast", body)
    at = foot + along * min(gap, height)
    bpy.ops.mesh.primitive_cube_add(size=1, location=at + Vector((0.3, 0, 0)))
    bpy.context.object.scale = (0.7, 0.12, 0.16)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add("Arrow shaft", signal)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.26, depth=0.42, location=at + Vector((0.82, 0, 0)), rotation=(0, math.pi / 2, 0))
    add("Arrow head", signal)


def run(job):
    kind = job["do"]
    if kind == "probe":
        return {"version": bpy.app.version_string, "gltf": hasattr(bpy.ops.export_scene, "gltf")}
    if kind == "beacon":
        beacon(job["gap"])
        bpy.ops.wm.save_as_mainfile(filepath=job["out"], compress=False)
        return inspect()
    open_file(job["file"])
    if kind == "inspect":
        return inspect()
    if kind == "preview":
        found = inspect()
        if "size" not in found:
            raise ValueError("nothing to look at: the file has no visible mesh")
        files = render_views({**job, "low": found["low"], "high": found["high"]})
        spread = sheet(files, os.path.join(job["folder"], "sheet.png"), job["small"])
        blank = [n for n, s in zip(job["views"], spread) if s < 0.005]
        return {"files": [os.path.basename(f) for f in files], "sheet": "sheet.png", "blank": blank}
    if kind == "export":
        # Modifiers are applied to the copy that is written; the .blend stays as it is.
        found = inspect()
        bpy.ops.export_scene.gltf(filepath=job["out"], export_format="GLB", export_apply=True, export_yup=True, use_renderable=True, export_cameras=False, export_lights=False)
        return {**found, "blender": bpy.app.version_string}
    raise ValueError(f"unknown job {kind}")


if __name__ == "__main__":
    task = json.loads(sys.argv[sys.argv.index("--") + 1])
    result = run(task)
    with open(task["answer"], "w") as out:
        json.dump(result, out)

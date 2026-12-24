#!/usr/bin/env python3
"""Tools for making 3D assets and for keeping track of what was really checked.

    art.py doctor                          what works on this computer
    art.py smoke                           try all of it on a small test subject
    art.py start <asset> --brief <text>    make a run folder for a new asset
    art.py use <run> <file.blend>          say which editable file the run is about
    art.py inspect <file>                  sizes, triangles, materials, problems
    art.py preview <run> [--final]         render labelled views and a contact sheet
    art.py export <run>                    write candidate.glb, check it, load it back
    art.py validate <file.glb>             check that a GLB is sound
    art.py packet <run> [--with <picture>] make the folder an independent reviewer sees
    art.py verdict <run> approve|revise|insufficient-evidence --notes <file>
    art.py record <run> runtime passed|failed --evidence <file>
    art.py status <run>                    what is passed, failed, pending or stale

A run is a folder in media/original/art/ with a run.json. Every check is tied to
the exact file it looked at: change the file, and the check counts no more.
Needs only Python 3.9 and, for anything with a picture or a model, Blender
(BLENDER_BIN, or `blender` on the PATH). docs/art-team.md has the whole story.
"""

import argparse
import datetime
import hashlib
import json
import math
import os
import platform
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUNS = ROOT / "media" / "original" / "art"
VIEWS = ["front", "side", "rear", "three-quarter", "top"]
REQUIRED = ["export", "preview", "review"]


class Problem(Exception):
    """Something the person or agent can act on; printed without a traceback."""


# ── Files ────────────────────────────────────────────────────────────────────


def sha(path):
    digest = hashlib.sha256()
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def write_json(path, data):
    """All or nothing: a crash leaves the old file, never half a new one."""
    handle, name = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(handle, "w") as file:
        json.dump(data, file, indent=2)
        file.write("\n")
    os.replace(name, path)


def load(run):
    folder = Path(run).resolve()
    if folder.name == "run.json":
        folder = folder.parent
    if not (folder / "run.json").is_file():
        raise Problem(f"{run} is not a run: it has no run.json. Make one with: art.py start <asset>")
    return folder, json.loads((folder / "run.json").read_text())


def save(folder, data):
    write_json(folder / "run.json", data)


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def picture_ok(path):
    return path.is_file() and path.read_bytes()[:8] in (b"\x89PNG\r\n\x1a\n",) or (
        path.is_file() and path.read_bytes()[:3] == b"\xff\xd8\xff"
    )


# ── Blender ──────────────────────────────────────────────────────────────────


def find_blender():
    chosen = os.environ.get("BLENDER_BIN")
    if chosen:
        return shutil.which(chosen)
    return shutil.which("blender") or next(
        (p for p in ("/Applications/Blender.app/Contents/MacOS/Blender", "/opt/blender/blender") if os.access(p, os.X_OK)), None
    )


def blender(job, timeout=1800):
    program = find_blender()
    if not program:
        raise Problem("Blender not found. Install it (brew install --cask blender, or in a cloud session: bash tools/cloud/setup.sh blender), or set BLENDER_BIN.")
    with tempfile.TemporaryDirectory() as folder:
        answer = Path(folder) / "answer.json"
        command = [program, "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1"]
        command += ["--python", str(ROOT / "tools/art/blend.py"), "--", json.dumps({**job, "answer": str(answer)})]
        done = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
        if done.returncode or not answer.is_file():
            lines = [l for l in (done.stdout + done.stderr).splitlines() if l.strip()]
            raise Problem(f"Blender failed at '{job['do']}':\n  " + "\n  ".join(lines[-12:]))
        return json.loads(answer.read_text())


# ── GLB ──────────────────────────────────────────────────────────────────────

COMPONENTS = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
PARTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def check_glb(path):
    """The problems in a GLB, and what is in it. A sound container with real
    triangles in it; for the whole specification use Khronos' glTF Validator."""
    data = Path(path).read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        return ["it is not a GLB file"], {}
    version, length = struct.unpack_from("<II", data, 4)
    problems = []
    if version != 2:
        problems.append(f"it is glTF {version}, not 2")
    if length != len(data):
        return problems + [f"it says it has {length} bytes but has {len(data)}: cut off?"], {}
    chunks, at = {}, 12
    while at + 8 <= length:
        size, kind = struct.unpack_from("<I4s", data, at)
        chunks.setdefault(kind, data[at + 8 : at + 8 + size])
        at += 8 + size
    try:
        doc = json.loads(chunks[b"JSON"])
    except (KeyError, ValueError):
        return problems + ["its description can't be read"], {}
    binary = chunks.get(b"BIN\0", b"")
    accessors, views = doc.get("accessors", []), doc.get("bufferViews", [])
    for i, view in enumerate(views):
        # Compressed with meshopt, the bytes in the file are the ones the extension
        # points to. The view itself then names a stand-in buffer that isn't in the file.
        stored = next((e for n, e in view.get("extensions", {}).items() if n.endswith("_meshopt_compression")), view)
        inside = stored["buffer"] == 0 and "uri" not in doc["buffers"][0]
        if inside and stored.get("byteOffset", 0) + stored["byteLength"] > len(binary):
            problems.append(f"buffer view {i} reaches past the end of the file")
    for i, a in enumerate(accessors):
        for value in a.get("min", []) + a.get("max", []):
            if not math.isfinite(value):
                problems.append(f"accessor {i} has a bound that is not a number")
        if "bufferView" in a and a["bufferView"] < len(views):
            need = COMPONENTS[a["componentType"]] * PARTS[a["type"]]
            view = views[a["bufferView"]]
            stride = view.get("byteStride", need)
            if a["count"] and a.get("byteOffset", 0) + stride * (a["count"] - 1) + need > view["byteLength"]:
                problems.append(f"accessor {i} reads past its buffer view")
    triangles = 0
    drawn = {n["mesh"] for n in doc.get("nodes", []) if "mesh" in n}
    for m in drawn:
        for p in doc["meshes"][m]["primitives"]:
            if p.get("mode", 4) == 4:
                triangles += accessors[p.get("indices", p["attributes"].get("POSITION"))]["count"] // 3
    if not triangles:
        problems.append("it has nothing to draw")
    for image in doc.get("images", []):
        if "uri" in image and not image["uri"].startswith("data:") and not (Path(path).parent / image["uri"]).is_file():
            problems.append(f"the texture {image['uri']} is missing")
    return problems, {
        "triangles": triangles,
        "materials": sorted(m.get("name", "") for m in doc.get("materials", [])),
        "textures": len(doc.get("images", [])),
        "extensions": sorted(doc.get("extensionsRequired", [])),
        "bytes": len(data),
    }


def compare(source, back):
    """What got lost between the editable file and the exported one."""
    lost = []
    for i, axis in enumerate("xyz"):
        a, b = source["size"][i], back["size"][i]
        if abs(a - b) > max(0.01 * max(source["size"]), 1e-4):
            lost.append(f"it is {b} along {axis}, but {a} in the source")
        for end in ("low", "high"):
            if abs(source[end][i] - back[end][i]) > max(0.01 * max(source["size"]), 1e-4):
                lost.append(f"it moved or turned along {axis}")
                break
    if source["materials"] != back["materials"]:
        lost.append(f"materials are {back['materials']}, but {source['materials']} in the source")
    if source["triangles"] != back["triangles"]:
        lost.append(f"it has {back['triangles']} triangles, but {source['triangles']} in the source")
    if len(source["animations"]) > len(back["animations"]):
        lost.append(f"{len(source['animations'])} animations became {len(back['animations'])}")
    return lost


# ── Runs ─────────────────────────────────────────────────────────────────────


def start(asset, brief="", folder=None):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", asset):
        raise Problem("name the asset with small letters, digits and dashes, such as signal-tower")
    base = Path(folder) if folder else RUNS / asset
    base.mkdir(parents=True, exist_ok=True)
    number = 1 + max([int(p.name[1:]) for p in base.glob("r[0-9]*") if p.name[1:].isdigit()], default=0)
    run = base / f"r{number}"
    run.mkdir()
    git = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True)
    save(run, {"asset": asset, "made": now(), "revision": git.stdout.strip(), "brief": brief, "source": None, "checks": {}, "verdicts": []})
    return run


def use(run, file):
    folder, data = load(run)
    file = Path(file).resolve()
    if file.suffix != ".blend" or not file.is_file():
        raise Problem("the editable file has to be a .blend that exists")
    data["source"] = os.path.relpath(file, folder)
    save(folder, data)


def source_of(folder, data):
    if not data["source"]:
        raise Problem("the run has no editable file yet: art.py use <run> <file.blend>")
    file = (folder / data["source"]).resolve()
    if not file.is_file():
        raise Problem(f"the editable file is gone: {data['source']}")
    return file


def note(folder, data, check, state, of, **more):
    data["checks"][check] = {"state": state, "of": of, "when": now(), **more}
    save(folder, data)


def keep(folder, data):
    """Puts the last candidate that was rendered aside, to compare the next one with."""
    candidate, sheet = folder / "candidate.glb", folder / "views" / "sheet.png"
    if not candidate.is_file() or not sheet.is_file() or data["checks"].get("preview", {}).get("of") != sha(candidate):
        return
    earlier = folder / "earlier"
    earlier.mkdir(exist_ok=True)
    number = 1 + len(list(earlier.glob("*.glb")))
    shutil.copyfile(candidate, earlier / f"{number}.glb")
    shutil.copyfile(sheet, earlier / f"{number}.png")
    source = folder / (data["source"] or "")
    if source.is_file() and sha(source) == data.get("source_sha"):
        shutil.copyfile(source, earlier / f"{number}.blend")


def export(run):
    folder, data = load(run)
    source = source_of(folder, data)
    candidate = folder / "candidate.glb"
    keep(folder, data)
    before = blender({"do": "export", "file": str(source), "out": str(candidate)})
    problems, facts = check_glb(candidate)
    if not problems:
        # Loaded back in a fresh Blender, so that nothing left in memory helps.
        problems = compare(before, blender({"do": "inspect", "file": str(candidate)}))
    validator = shutil.which("gltf_validator")
    khronos = "not run (gltf_validator is not installed)"
    if validator:
        done = subprocess.run([validator, "-o", str(candidate)], capture_output=True, text=True)
        khronos = "passed" if done.returncode == 0 else "failed"
        if done.returncode:
            problems.append("Khronos' glTF Validator found errors")
    data["source_sha"] = sha(source)
    data["blender"] = before["blender"]
    note(folder, data, "export", "failed" if problems else "passed", sha(candidate), problems=problems, facts=facts, khronos=khronos)
    return problems, facts, khronos


def preview(run, final=False, views=None):
    """Pictures of the candidate if there is one, otherwise of the editable file."""
    folder, data = load(run)
    candidate = folder / "candidate.glb"
    file = candidate if candidate.is_file() else source_of(folder, data)
    out = folder / ("views" if file == candidate else "draft")
    out.mkdir(exist_ok=True)
    for old in out.glob("*.png"):
        old.unlink()
    settings = {"size": 768 if final else 384, "samples": 96 if final else 24, "small": 96, "views": views or VIEWS}
    answer = blender({"do": "preview", "file": str(file), "folder": str(out), **settings})
    state = "failed" if answer["blank"] else "passed"
    if file == candidate:
        note(folder, data, "preview", state, sha(candidate), blank=answer["blank"], settings=settings)
    if answer["blank"]:
        raise Problem(f"blank picture: {', '.join(answer['blank'])}")
    return out / answer["sheet"]


def packet(run, extra=()):
    """What an independent reviewer gets: the brief and pictures with neutral names.
    Nothing says who made it, how, or what anyone thought of it."""
    folder, data = load(run)
    candidate = folder / "candidate.glb"
    seen = data["checks"].get("preview", {})
    if not candidate.is_file() or seen.get("of") != sha(candidate) or seen["state"] != "passed":
        raise Problem("render the candidate first: art.py export <run>, then art.py preview <run> --final")
    out = folder / "packet"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir()
    names, pictures = {}, sorted((folder / "views").glob("*.png")) + [Path(p) for p in extra]
    for i, picture in enumerate(pictures):
        if not picture_ok(picture):
            raise Problem(f"{picture.name} is not a picture that can be opened")
        name = f"view-{chr(ord('a') + i)}{picture.suffix.lower()}"
        shutil.copyfile(picture, out / name)
        names[name] = sha(out / name)
    (out / "brief.md").write_text(f"# What was asked for\n\n{data['brief'] or '(no brief was written)'}\n\n# Pictures\n\n" + "".join(f"- {n}\n" for n in names))
    data["packet"] = {"of": sha(candidate), "files": names}
    save(folder, data)
    return out


def packet_problems(folder, data):
    """Why a packet can't support a verdict on the candidate as it is now."""
    given, candidate = data.get("packet"), folder / "candidate.glb"
    if not given:
        return ["there is no review packet: art.py packet <run>"]
    problems = []
    if not candidate.is_file() or given["of"] != sha(candidate):
        problems.append("the candidate changed after the packet was made")
    for name, digest in given["files"].items():
        file = folder / "packet" / name
        if not file.is_file():
            problems.append(f"{name} is missing from the packet")
        elif sha(file) != digest or not picture_ok(file):
            problems.append(f"{name} is not the picture the packet was made with")
    return problems


def verdict(run, said, notes):
    folder, data = load(run)
    problems = packet_problems(folder, data)
    if problems and said != "insufficient-evidence":
        raise Problem("insufficient evidence for this verdict:\n  " + "\n  ".join(problems))
    text = Path(notes).read_text()
    if not text.strip():
        raise Problem("a verdict needs its notes: which views were looked at, and what was seen")
    of = data.get("packet", {}).get("of")
    data["verdicts"].append({"verdict": said, "of": of, "when": now(), "notes": text})
    state = {"approve": "passed", "revise": "failed"}.get(said, "pending")
    note(folder, data, "review", state, of, verdict=said)


def record(run, check, state, evidence):
    folder, data = load(run)
    candidate = folder / "candidate.glb"
    if not candidate.is_file():
        raise Problem("there is no candidate to have checked: art.py export <run>")
    file = Path(evidence).resolve()
    if not file.is_file() or not file.stat().st_size:
        raise Problem("the evidence has to be a file that exists, such as a screenshot")
    note(folder, data, check, state, sha(candidate), evidence=os.path.relpath(file, folder), evidence_sha=sha(file))


def status(run):
    """Every check as it stands now, from the files themselves."""
    folder, data = load(run)
    candidate = folder / "candidate.glb"
    current = sha(candidate) if candidate.is_file() else None
    states = {}
    for name in REQUIRED + [c for c in data["checks"] if c not in REQUIRED]:
        check = data["checks"].get(name)
        if not check or not current:
            states[name] = "pending"
        elif check["of"] != current:
            states[name] = "stale: the candidate changed since"
        elif name == "review" and packet_problems(folder, data):
            states[name] = "stale: " + packet_problems(folder, data)[0]
        elif "evidence" in check and (not (folder / check["evidence"]).is_file() or sha(folder / check["evidence"]) != check["evidence_sha"]):
            states[name] = "stale: its evidence changed or is gone"
        else:
            states[name] = check["state"]
    if current and data["source"]:
        file = folder / data["source"]
        if not file.is_file() or sha(file) != data.get("source_sha"):
            states["export"] = "stale: the editable file changed since"
    states.setdefault("runtime", "pending")
    return states


NEXT = {
    "export": "art.py export <run>",
    "preview": "art.py preview <run> --final",
    "review": "art.py packet <run>, then a new art-director looks at the packet, then art.py verdict",
    "runtime": "load candidate.glb into the scene editor or the app, take a screenshot, then art.py record <run> runtime",
}


def show_status(run):
    states = status(run)
    for name, state in states.items():
        print(f"  {name:9} {state}")
    first = next((n for n in REQUIRED + ["runtime"] if states.get(n) != "passed"), None)
    print(f"Next: {NEXT[first]}" if first else "Everything passed.")
    return states


# ── Doctor ───────────────────────────────────────────────────────────────────


def answers(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except OSError:
        return False


def doctor(no_mcp=False):
    """Looks, and changes nothing. `tested` means it was really used just now."""
    rows = [("computer", "", f"{platform.system()} {platform.machine()}{', a cloud session' if os.environ.get('CLAUDE_CODE_REMOTE') else ''}")]
    rows.append(("disk", "", f"{shutil.disk_usage(ROOT).free / 1e9:.0f} GB free"))
    program, usable = find_blender(), False
    if not program:
        rows.append(("Blender", "unavailable", "install it, or set BLENDER_BIN. Nothing can be modelled or rendered without it"))
    else:
        try:
            facts = blender({"do": "probe"}, timeout=120)
            usable = facts["gltf"]
            rows.append(("Blender", "tested", facts["version"] + ("" if usable else ", but without its glTF exporter")))
        except (Problem, subprocess.TimeoutExpired) as problem:
            rows.append(("Blender", "installed", f"but it does not run: {str(problem).splitlines()[-1].strip()}"))
    for name, program in (("node", "node"), ("glTF Validator", "gltf_validator")):
        found = shutil.which(program)
        rows.append((name, "installed" if found else "unavailable", "" if found else ("optional" if program != "node" else "needed by the checks before a push")))
    for name, port, how in (("scene editor", 9086, "task editors"), ("audio editor", 9171, "task editors"), ("live Blender", 9876, "its MCP add-on; optional")):
        up = not no_mcp and answers(port)
        rows.append((name, "reachable" if up else "unavailable", f"port {port}" if up else how))
    for name, state, more in rows:
        print(f"  {name:15} {state:12} {more}".rstrip())
    print("Reachable only means that something answers on the port. Ask it (pairing_status, get_scene_info) before relying on it.")
    print("Usable now: " + ("scripted modelling, rendering, export and checks." if usable else "only keeping track of runs."))
    return usable


# ── Smoke ────────────────────────────────────────────────────────────────────


def refuses(what, action):
    try:
        action()
    except Problem:
        return
    raise Problem(f"{what} should have been refused, and was not")


def smoke():
    """Every command once, on a small beacon, and the mistakes they must catch."""
    done = []

    def ok(text):
        done.append(text)
        print(f"  passed  {text}", flush=True)

    print("What is here (as if no editor were running):")
    if not doctor(no_mcp=True):
        raise Problem("the rest needs Blender")
    base = Path(tempfile.mkdtemp(prefix="art-smoke-"))
    print(f"In {base}:")
    runs = {}
    for version, gap in (("low", 0.35), ("high", 1.3)):
        run = start("beacon", "An inspection beacon: a broad base, a tilted mast, and an arrow pointing to +X that reads at thumbnail size.", base / version)
        found = blender({"do": "beacon", "gap": gap, "out": str(run / "beacon.blend")})
        if found["triangles"] < 50 or len(found["materials"]) != 2 or found["high"][0] <= -found["low"][0]:
            raise Problem(f"the beacon came out wrong: {found}")
        use(run, run / "beacon.blend")
        problems, facts, khronos = export(run)
        if problems:
            raise Problem("export: " + "; ".join(problems))
        preview(run)
        runs[version] = run
    ok("two versions modelled, exported, loaded back and rendered")
    print(f"          Khronos' validator: {khronos}")
    run = runs["high"]

    for name, content in (("empty.glb", b""), ("cut.glb", (run / "candidate.glb").read_bytes()[:-200])):
        (base / name).write_bytes(content)
        if not check_glb(base / name)[0]:
            raise Problem(f"{name} should not pass validation")
    empty = json.dumps({"asset": {"version": "2.0"}}).encode()
    empty += b" " * (-len(empty) % 4)
    (base / "nothing.glb").write_bytes(b"glTF" + struct.pack("<II", 2, 20 + len(empty)) + struct.pack("<I4s", len(empty), b"JSON") + empty)
    if "it has nothing to draw" not in check_glb(base / "nothing.glb")[0]:
        raise Problem("a GLB without triangles should not pass validation")
    ok("empty, cut-off and pointless exports are refused")

    notes = base / "notes.txt"
    notes.write_text("Written by the smoke test, not by a reviewer: it only tries the bookkeeping.\n")
    refuses("a verdict without a packet", lambda: verdict(run, "approve", notes))
    where = packet(run)
    lost = where / "view-a.png"
    kept = lost.read_bytes()
    lost.unlink()
    refuses("a verdict on a packet with a picture missing", lambda: verdict(run, "approve", notes))
    lost.write_bytes(kept)
    verdict(run, "approve", notes)
    if status(run)["review"] != "passed":
        raise Problem("the verdict was not kept")
    ok("a verdict needs the whole packet")

    with open(run / "candidate.glb", "ab") as file:
        file.write(b"\0")
    if any(not status(run)[c].startswith("stale") for c in REQUIRED):
        raise Problem("a changed candidate kept its approval")
    ok("a changed candidate loses its approval")

    before = sha(runs["low"] / "candidate.glb")
    if export(run)[0] or export(runs["low"])[0]:
        raise Problem("the second export failed")
    if not (runs["low"] / "earlier" / "1.png").is_file() or sha(runs["low"] / "earlier" / "1.glb") != before:
        raise Problem("the version before was not kept")
    ok("the version before is kept")
    again = json.loads(subprocess.run([sys.executable, __file__, "status", str(run), "--json"], capture_output=True, text=True, check=True).stdout)
    if again["export"] != "passed" or again["runtime"] != "pending":
        raise Problem(f"a fresh process reads the run differently: {again}")
    ok("a fresh process picks the run up again")

    print("\nNot covered: whether it looks good, the scene editor, and the app itself. Look at both versions, side by side:")
    for version, run in runs.items():
        print(f"  {run / 'views' / 'sheet.png'}")
    print("The arrow should point right in `front` and left in `rear`, and read better in `high` than in `low`.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True, metavar="command")

    def command(name, *names):
        sub = commands.add_parser(name)
        for each in names:
            sub.add_argument(each)
        return sub

    command("doctor").add_argument("--no-mcp", action="store_true", help="act as if no editor were running")
    command("smoke")
    command("start", "asset").add_argument("--brief", default="")
    command("use", "run", "file")
    command("inspect", "file")
    sub = command("preview", "run")
    sub.add_argument("--final", action="store_true", help="larger and cleaner, for a review")
    sub.add_argument("--views", nargs="+", choices=VIEWS)
    command("export", "run")
    command("validate", "file")
    command("packet", "run").add_argument("--with", dest="extra", nargs="+", default=[])
    sub = command("verdict", "run")
    sub.add_argument("said", choices=["approve", "revise", "insufficient-evidence"])
    sub.add_argument("--notes", required=True)
    sub = command("record", "run")
    sub.add_argument("check", choices=["runtime"])
    sub.add_argument("state", choices=["passed", "failed"])
    sub.add_argument("--evidence", required=True)
    command("status", "run").add_argument("--json", action="store_true")
    a = parser.parse_args()

    if a.command == "doctor":
        doctor(a.no_mcp)
    elif a.command == "smoke":
        smoke()
    elif a.command == "start":
        print(start(a.asset, a.brief))
    elif a.command == "use":
        use(a.run, a.file)
    elif a.command == "inspect":
        print(json.dumps(blender({"do": "inspect", "file": str(Path(a.file).resolve())}), indent=2))
    elif a.command == "preview":
        print(preview(a.run, a.final, a.views))
    elif a.command in ("export", "validate"):
        if a.command == "export":
            problems, facts, khronos = export(a.run)
            print(f"Khronos' validator: {khronos}")
        else:
            problems, facts = check_glb(a.file)
        print(json.dumps(facts, indent=2))
        if problems:
            raise Problem("\n  ".join(["it has problems:"] + problems))
    elif a.command == "packet":
        print(packet(a.run, a.extra))
    elif a.command == "verdict":
        verdict(a.run, a.said, a.notes)
        show_status(a.run)
    elif a.command == "record":
        record(a.run, a.check, a.state, a.evidence)
        show_status(a.run)
    elif a.command == "status":
        if a.json:
            print(json.dumps(status(a.run)))
        else:
            show_status(a.run)


if __name__ == "__main__":
    try:
        main()
    except Problem as problem:
        sys.exit(f"art.py: {problem}")

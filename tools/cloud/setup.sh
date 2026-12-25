#!/bin/bash
# Sets up a Claude Code cloud environment (Ubuntu 24.04, x86-64, no GPU) for the
# AWSM templates. It is the same file in all of them, so one environment is enough
# for every project that began as one. Load this file as the environment's "Setup script": docs/cloud.md says
# how. It runs as root, before the repo is there, and its result is kept for later
# sessions. Not for your own computer: `task setup` is for that.
#
# It has four parts, which don't need each other:
#
#   build       Task, Trunk, and stable and nightly Rust for wasm
#   emscripten  for the templates in C: Emscripten, wasm-bindgen and wasm-opt
#   webgpu      /opt/webgpu/chrome, a Chrome that can run the app without a GPU
#   blender     for tools/art. Needs download.blender.org to be allowed
#
# A part that fails says so and is left out, so that a session still starts. To
# try one again in a session: bash tools/cloud/setup.sh webgpu
set -uo pipefail

if [ "$(uname -sm)" != "Linux x86_64" ] || [ "$(id -u)" != 0 ]; then
  echo "This script is for a cloud machine: Linux on x86-64, as root. Nothing was done."
  exit 0
fi
export DEBIAN_FRONTEND=noninteractive
export HOME="${HOME:-/root}"
export PATH="$HOME/.cargo/bin:$PATH"

# get <url> <sha256> <file>. It gives up after three minutes: one slow server must not
# keep the whole setup from being saved (see below).
get() {
  curl -fsSL --connect-timeout 20 --max-time 180 --retry 3 --retry-max-time 60 -o "$3" "$1" && echo "$2  $3" | sha256sum --check --quiet
}

# ── build ────────────────────────────────────────────────────────────────────

setup_build() {
  local temp
  temp=$(mktemp -d)
  trap "rm -rf '$temp'" EXIT

  get https://github.com/go-task/task/releases/download/v3.55.0/task_linux_amd64.tar.gz \
    82ed42072d958476ee5da1619366bcc6bff06cc567eb1403e83be3b03a21dd03 "$temp/task.tar.gz"
  tar -xzf "$temp/task.tar.gz" -C /usr/local/bin task
  get https://github.com/trunk-rs/trunk/releases/download/v0.22.3/trunk-x86_64-unknown-linux-gnu.tar.gz \
    755255661b7742c87dcf7f966d71c5b0b36cc45ab937305f3a5d297c46f5e797 "$temp/trunk.tar.gz"
  tar -xzf "$temp/trunk.tar.gz" -C /usr/local/bin trunk
  trunk --version

  # Either may be there already, but old: this updates them.
  rustup toolchain install stable nightly --profile minimal --component rustfmt,clippy,rust-src \
    --target wasm32-unknown-unknown --no-self-update
}

# ── emscripten ───────────────────────────────────────────────────────────────

setup_emscripten() {
  local bin=/usr/local/bin temp name
  temp=$(mktemp -d)
  trap "rm -rf '$temp'" EXIT

  # Exactly the version in renderer/Cargo.lock: `task claude:check` says when it differs.
  local wasm_bindgen=0.2.131
  get "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$wasm_bindgen/wasm-bindgen-$wasm_bindgen-x86_64-unknown-linux-musl.tar.gz" \
    98086fb6ceb07d67906c476c7d1ea86fa1a0c6b8ccf5d1023acdaf7088fec862 "$temp/bindgen.tar.gz"
  tar -xzf "$temp/bindgen.tar.gz" -C "$bin" --strip-components=1 --wildcards '*/wasm-bindgen'

  # wasm-opt.
  get https://github.com/WebAssembly/binaryen/releases/download/version_134.a/binaryen-version_134.a-x86_64-linux.tar.gz \
    1d36402f83ccef82f7d53ed5cc4a1f55b73b4e9e141e469397cdcdc33d46f6dd "$temp/binaryen.tar.gz"
  rm -rf /opt/binaryen
  mkdir -p /opt/binaryen
  tar -xzf "$temp/binaryen.tar.gz" -C /opt/binaryen --strip-components=1
  ln -sf /opt/binaryen/bin/wasm-opt "$bin/wasm-opt"

  # Emscripten's commands only work from their own folder, and nothing set in
  # PATH here would reach a session. So bin/ has small commands that call them,
  # next to libexec/, which is where app/cmake looks for the rest.
  rm -rf /opt/emsdk /opt/emscripten
  git clone --quiet --depth 1 https://github.com/emscripten-core/emsdk.git /opt/emsdk
  /opt/emsdk/emsdk install latest
  /opt/emsdk/emsdk activate latest
  mkdir -p /opt/emscripten/bin
  ln -s /opt/emsdk/upstream/emscripten /opt/emscripten/libexec
  for name in emcc em++ emar emranlib emcmake emmake em-config; do
    printf '#!/bin/sh\nexec /opt/emsdk/upstream/emscripten/%s "$@"\n' "$name" > "/opt/emscripten/bin/$name"
    chmod +x "/opt/emscripten/bin/$name"
    ln -sf "/opt/emscripten/bin/$name" "$bin/$name"
  done
  emcc --version | head -1
}

# ── webgpu ───────────────────────────────────────────────────────────────────

# Chrome draws WebGPU on the processor here, with Mesa's Lavapipe. The Chrome that
# is already there isn't touched: this makes a changed copy of it.
#
# Why flags aren't enough: without a GPU, Chrome only offers what it takes for its
# own SwiftShader, which allows 16 sampled textures per shader stage. That is too
# few for awsm-renderer. So the copy loads the system's Vulkan loader under
# SwiftShader's file name, and a small Vulkan layer gives Lavapipe SwiftShader's
# device numbers. The layer also raises Lavapipe's largest storage binding from
# 128 MB to 1 GB, because the renderer binds 256 MB.
setup_webgpu() {
  local D=/opt/webgpu browser="" binary driver
  rm -f "$D/chrome"

  # The real browser's folder: /usr/bin/google-chrome only starts it.
  for binary in /opt/google/chrome/chrome "$(readlink -f /usr/bin/google-chrome)" $(ls -d /opt/pw-browsers/chromium-*/{chrome-linux*,real/chrome-linux*}/chrome 2>/dev/null | sort -V); do
    if [ -f "$(dirname "$binary")/libvk_swiftshader.so" ]; then browser=$(dirname "$binary"); fi
  done
  if [ -z "$browser" ]; then
    echo "No Chrome found in /opt/pw-browsers or /opt/google/chrome"
    return 1
  fi
  mkdir -p "$D/shim"
  rm -rf "$D/browser"
  cp -a "$browser" "$D/browser"
  rm -f "$D/browser/libvk_swiftshader.so"
  cp -L /usr/lib/x86_64-linux-gnu/libvulkan.so.1 "$D/browser/libvk_swiftshader.so"

  cat > "$D/shim/shim.c" <<'C'
#include <string.h>
#include <vulkan/vulkan.h>
#include <vulkan/vk_layer.h>
#define F(n) if (!strcmp(name, "vk" #n)) return (PFN_vkVoidFunction)my_##n
#define NEXT(T, S) T *l = (T *)ci->pNext; \
  while (l && !(l->sType == S && l->function == VK_LAYER_LINK_INFO)) l = (T *)l->pNext; \
  if (!l) return VK_ERROR_INITIALIZATION_FAILED
static PFN_vkGetInstanceProcAddr gipa;
static PFN_vkGetDeviceProcAddr gdpa;
static PFN_vkGetPhysicalDeviceProperties p1;
static PFN_vkGetPhysicalDeviceProperties2 p2;
static VkInstance inst;
static void fix(VkPhysicalDeviceProperties *p) {
  p->limits.maxStorageBufferRange = 1u << 30;
  p->vendorID = 0x1AE0; p->deviceID = 0xC0DE; p->deviceType = VK_PHYSICAL_DEVICE_TYPE_CPU;
}
static void my_GetPhysicalDeviceProperties(VkPhysicalDevice d, VkPhysicalDeviceProperties *p) { p1(d, p); fix(p); }
static void my_GetPhysicalDeviceProperties2(VkPhysicalDevice d, VkPhysicalDeviceProperties2 *p) {
  p2(d, p); fix(&p->properties);
}
#define my_GetPhysicalDeviceProperties2KHR my_GetPhysicalDeviceProperties2
static VkResult my_CreateInstance(const VkInstanceCreateInfo *ci, const VkAllocationCallbacks *a, VkInstance *i) {
  NEXT(VkLayerInstanceCreateInfo, VK_STRUCTURE_TYPE_LOADER_INSTANCE_CREATE_INFO);
  gipa = l->u.pLayerInfo->pfnNextGetInstanceProcAddr; l->u.pLayerInfo = l->u.pLayerInfo->pNext;
  VkResult r = ((PFN_vkCreateInstance)gipa(NULL, "vkCreateInstance"))(ci, a, i);
  if (r) return r;
  inst = *i;
  p1 = (void *)gipa(inst, "vkGetPhysicalDeviceProperties");
  p2 = (void *)gipa(inst, "vkGetPhysicalDeviceProperties2");
  if (!p2) p2 = (void *)gipa(inst, "vkGetPhysicalDeviceProperties2KHR");
  return r;
}
static VkResult my_CreateDevice(VkPhysicalDevice d, const VkDeviceCreateInfo *ci, const VkAllocationCallbacks *a,
                                VkDevice *o) {
  NEXT(VkLayerDeviceCreateInfo, VK_STRUCTURE_TYPE_LOADER_DEVICE_CREATE_INFO);
  PFN_vkGetInstanceProcAddr g = l->u.pLayerInfo->pfnNextGetInstanceProcAddr;
  gdpa = l->u.pLayerInfo->pfnNextGetDeviceProcAddr; l->u.pLayerInfo = l->u.pLayerInfo->pNext;
  return ((PFN_vkCreateDevice)g(inst, "vkCreateDevice"))(d, ci, a, o);
}
PFN_vkVoidFunction my_GetDeviceProcAddr(VkDevice d, const char *name) { F(GetDeviceProcAddr); return gdpa(d, name); }
PFN_vkVoidFunction my_GetInstanceProcAddr(VkInstance i, const char *name) {
  F(GetInstanceProcAddr); F(GetDeviceProcAddr); F(CreateInstance); F(CreateDevice);
  F(GetPhysicalDeviceProperties); F(GetPhysicalDeviceProperties2); F(GetPhysicalDeviceProperties2KHR);
  return gipa ? gipa(i, name) : NULL;
}
C
  gcc -shared -fPIC -O1 -o "$D/shim/libshim.so" "$D/shim/shim.c"
  cat > "$D/shim/shim.json" <<J
{"file_format_version":"1.1.0","layer":{"name":"VK_LAYER_webgpu_shim","type":"GLOBAL",
"library_path":"$D/shim/libshim.so","api_version":"1.4.300","implementation_version":"1","description":"shim",
"functions":{"vkGetInstanceProcAddr":"my_GetInstanceProcAddr","vkGetDeviceProcAddr":"my_GetDeviceProcAddr"}}}
J

  # Last, so that it is only there if everything above worked. It has no sandbox:
  # use it for your own pages, not for browsing.
  driver=$(ls /usr/share/vulkan/icd.d/lvp_icd*.json | head -1)
  cat > "$D/launcher" <<S
#!/bin/sh
unset VK_DRIVER_FILES
export VK_LAYER_PATH=$D/shim VK_INSTANCE_LAYERS=VK_LAYER_webgpu_shim
export VK_ICD_FILENAMES=$driver
exec $D/browser/chrome --headless=new --no-sandbox --enable-unsafe-webgpu --enable-features=Vulkan,WebGPU \\
  --ignore-gpu-blocklist --use-angle=vulkan --use-webgpu-adapter=swiftshader --enable-unsafe-swiftshader \\
  --disable-gpu-sandbox --disable-gpu-watchdog --no-first-run "\$@"
S
  chmod +x "$D/launcher"
  mv "$D/launcher" "$D/chrome"
}

# ── blender ──────────────────────────────────────────────────────────────────

setup_blender() {
  local version=5.1.2 temp
  if command -v blender && blender --version | grep -q "^Blender ${version%.*}\."; then return; fi
  temp=$(mktemp -d)
  trap "rm -rf '$temp'" EXIT
  get "https://download.blender.org/release/Blender${version%.*}/blender-$version-linux-x64.tar.xz" \
    aaccb355f50183979b698bcce7467103a76261b5fa59f4972295842662a285fb "$temp/blender.tar.xz"
  rm -rf /opt/blender
  mkdir -p /opt/blender
  tar -xJf "$temp/blender.tar.xz" -C /opt/blender --strip-components=1
  ln -sf /opt/blender/blender /usr/local/bin/blender
  blender --background --factory-startup --python-exit-code 1 --python-expr 'import bpy; print("Blender", bpy.app.version_string, "works")'
}

# ── all of it ────────────────────────────────────────────────────────────────

if [ $# = 0 ]; then set -- build emscripten webgpu blender; fi
for part; do
  case "$part" in build | emscripten | webgpu | blender) ;; *) echo "No part is called $part: build, emscripten, webgpu, blender"; exit 0 ;; esac
done

# Two installs can't run at once, so everything from Ubuntu comes first. clang-19 is
# for the native tests of the templates in C: they use C23, which Ubuntu's own clang
# is too old for. The last two lines are what Blender links to, also when it never
# opens a window.
apt="apt-get -o Acquire::Retries=3 -o Acquire::http::Timeout=15 -o Acquire::https::Timeout=15"
$apt update -qq
$apt install -y -qq --no-install-recommends ca-certificates \
  clang clang-19 libclang-rt-19-dev cmake curl git gcc libc6-dev ninja-build xz-utils \
  mesa-vulkan-drivers libvulkan1 libvulkan-dev \
  libegl1 libgl1 libgomp1 libice6 libsm6 libx11-6 libxext6 libxfixes3 libxi6 \
  libxkbcommon0 libxrender1 libxxf86vm1 >/dev/null

# The parts run side by side: a setup that takes more than about five minutes
# isn't kept, and then every session would have to wait for it.
logs=$(mktemp -d)
for part; do
  ( set -Eeuo pipefail; "setup_$part" ) >"$logs/$part" 2>&1 &
  echo $! > "$logs/$part.pid"
done
for part; do
  if wait "$(cat "$logs/$part.pid")"; then
    echo "✓ $part"
  else
    echo "✗ $part failed, so it was left out. The end of what it said:"
    tail -15 "$logs/$part" | sed 's/^/    /'
  fi
done
rm -rf "$logs"
echo "The setup took $SECONDS seconds"
exit 0

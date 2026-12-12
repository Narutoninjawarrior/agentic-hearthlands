# Engineering references used by Hearth Core

## WASM-4 memory map

The official [WASM-4 memory layout](https://wasm4.org/docs/reference/memory/) describes a fixed 64 KiB memory, `PALETTE` at `0x0004` (16 bytes), `DRAW_COLORS` at `0x0014` (2 bytes), `GAMEPADS` at `0x0016`, and a 160×160 framebuffer at `0x00a0` occupying 6,400 bytes at two bits per pixel. The code uses those offsets for the cartridge and framebuffer core. This specification establishes the byte layout, not that a generated cart has been accepted or is playable in the official WASM-4 runtime.

## WASM-4 host functions

The official [WASM-4 Functions Reference](https://wasm4.org/docs/reference/functions/) specifies `rect(x, y, width, height)`, `text(str, x, y)`, `tone(frequency, duration, volume, flags)`, and the cartridge callbacks `start()` and `update()`. Its default string encoding is NUL-terminated ASCII; bytes `0x80–0xFF` represent individual characters in that default mode. The Tier 1 checker pins exact function signatures and the browser preview implements a subset of the documented host calls.

## WebAssembly binary and embedding boundary

The [WebAssembly Core Specification](https://webassembly.github.io/spec/core/) currently lists Core 3.0 (2026-12-03) and separates binary format, validation, and execution rules. Hearth Core's Tier 1 path walks bytes and does not instantiate them; its parser/emitter covers the supported standard section encoding and preserves custom payload bytes.

The official [WebAssembly security overview](https://webassembly.org/docs/security/) says module behavior is also subject to the embedding's policies and host APIs. That is why the Worker preview has a host-granted import set and bounded message/memory behavior, while still being labeled a browser responsiveness boundary rather than an OS security sandbox. A WebAssembly module or iframe is not by itself evidence of host isolation.

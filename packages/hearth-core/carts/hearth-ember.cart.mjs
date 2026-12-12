import { concatBytes, emitModule, op } from '../src/binary.js';

const i = (...parts) => concatBytes(...parts);
const code = i(
  // Palette: dark, hearth red, flame amber, light.
  op.i32Const(0x04), op.i32Const(0x120d24), op.i32Store(),
  op.i32Const(0x08), op.i32Const(0x2634a8), op.i32Store(),
  op.i32Const(0x0c), op.i32Const(0x38a8f2), op.i32Store(),
  op.i32Const(0x10), op.i32Const(0xe6f2ff), op.i32Store(),
  // Read the primary WASM-4 gamepad byte into local 0.
  op.i32Const(0x16), op.i32Load8U(), op.localSet(0),
  // Move the ember with left/right buttons.
  op.localGet(0), op.i32Const(16), op.i32And(), op.if(), op.globalGet(0), op.i32Const(2), op.i32Sub(), op.globalSet(0), op.end(),
  op.localGet(0), op.i32Const(32), op.i32And(), op.if(), op.globalGet(0), op.i32Const(2), op.i32Add(), op.globalSet(0), op.end(),
  // Button 1 increments the displayed score only on the pressed edge.
  op.localGet(0), op.i32Const(1), op.i32And(), op.if(),
    op.globalGet(2), op.i32Eqz(), op.if(), op.globalGet(1), op.i32Const(1), op.i32Add(), op.globalSet(1),
      op.i32Const(440), op.i32Const(5), op.i32Const(45), op.i32Const(0), op.call(2),
    op.end(),
  op.end(),
  op.localGet(0), op.i32Const(1), op.i32And(), op.globalSet(2),
  // Clear/fill the hearth stage.
  op.i32Const(0x14), op.i32Const(4), op.i32Store16(1),
  op.i32Const(12), op.i32Const(26), op.i32Const(136), op.i32Const(106), op.call(0),
  // Flame color and ember body.
  op.i32Const(0x14), op.i32Const(3), op.i32Store16(1),
  op.globalGet(0), op.i32Const(74), op.i32Const(12), op.i32Const(12), op.call(0),
  // Score bar grows when primary button is pressed.
  op.i32Const(0x14), op.i32Const(2), op.i32Store16(1),
  op.i32Const(24), op.i32Const(144), op.globalGet(1), op.i32Const(80), op.i32RemU(), op.i32Const(1), op.i32Add(), op.i32Const(5), op.call(0),
  // Label remains a bounded, NUL-terminated ASCII string in the data segment.
  op.i32Const(0x14), op.i32Const(4), op.i32Store16(1),
  op.i32Const(0x1000), op.i32Const(38), op.i32Const(42), op.call(1),
  op.end()
);

export function buildHearthEmber() {
  const title = new TextEncoder().encode('HEARTH EMBER · PRESS X TO SCORE\0');
  return emitModule({
    types: [
      { params: ['i32','i32','i32','i32'], results: [] },
      { params: ['i32','i32','i32'], results: [] },
      { params: ['i32','i32','i32','i32'], results: [] },
      { params: [], results: [] }
    ],
    imports: [
      { module:'env', name:'rect', kind:'function', typeIndex:0 },
      { module:'env', name:'text', kind:'function', typeIndex:1 },
      { module:'env', name:'tone', kind:'function', typeIndex:2 },
      { module:'env', name:'memory', kind:'memory', min:1, max:1 }
    ],
    functions: [{ typeIndex:3, locals:[{count:1,type:'i32'}], code }],
    globals: [
      { type:'i32', mutable:true, init:76 },
      { type:'i32', mutable:true, init:0 },
      { type:'i32', mutable:true, init:0 }
    ],
    exports: [{ name:'update', kind:'function', index:3 }],
    data: [{ offset:0x1000, bytes:title }]
  });
}

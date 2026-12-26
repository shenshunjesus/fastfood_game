// The menu, game clock and scene buttons live inside the AVM1 movie. Expose
// their own actions to Ruffle without changing the distributed SWF or guessing
// click coordinates. Both the original and zh-TW builds use these button IDs.
export const scenes = ["agricoltura", "allevamento", "retail", "brand"];
const buttons = new Map([
  [196, ["ffStart", "gotoAndPlay"]],
  [426, ["ffScene0", scenes[0]]],
  [428, ["ffScene1", scenes[1]]],
  [429, ["ffScene2", scenes[2]]],
  [430, ["ffScene3", scenes[3]]],
]);

// AVM1 actions use little-endian lengths and null-terminated ASCII names.
const u16 = n => [n & 255, n >> 8];
const str = name => [...name].map(c => c.charCodeAt(0)).concat(0);
const action = (code, data) => [code, ...u16(data.length), ...data];
const push = value => action(0x96, typeof value === "string"
  ? [0, ...str(value)] : [7, ...u16(value), 0, 0]);
function get(path) {
  const [variable, ...props] = path.split(".");
  return [...push(variable), 0x1c, ...props.flatMap(key => [...push(key), 0x4e])];
}

function callback(name, body) {
  // ExternalInterface.addCallback(name, _root, function () { ... })
  return [
    ...action(0x9b, [0, 0, 0, ...u16(body.length)]), ...body,
    ...get("_root"), ...push(name), ...push(3),
    ...get("flash.external.ExternalInterface"), ...push("addCallback"), 0x52, 0x17,
  ];
}

function bridgeTag(releases) {
  const menu = "_root.pianofinestre.finestraMenu";
  const fields = [
    "_root._currentframe", "_root.tutorial._visible", "_root.pulsantone._currentframe",
    "_global.zona", "_global.running", "_root.finestraGameOver._visible",
    menu + "._visible", menu + "._x", menu + "._y",
  ];
  const release = button => [...push(0), ...get("_root." + button), ...push("onRelease"), 0x52, 0x17, 0];
  const code = [
    // InitArray pops its first item first. Always read live state after mouse use.
    ...callback("ffState", [...fields.reverse().flatMap(get), ...push(fields.length), 0x42, 0x3e, 0]),
    ...callback("ffPause", [
      // A new game started after quitting while paused can retain the old speed.
      ...get("_root"), ...push("velocita"), ...push("NORMAL"), 0x4f,
      ...release("bott_pausa"),
    ]),
    ...callback("ffResume", release("normal")),
    ...Array.from(releases, ([name, body]) => callback(name, body)).flat(),
    0,
  ];
  // Long DoAction tag header followed by the actions.
  return new Uint8Array([...u16((12 << 6) | 63), ...u16(code.length), 0, 0, ...code]);
}

export async function addGameControls(bytes) {
  const signature = String.fromCharCode(...bytes.subarray(0, 3));
  if (!["CWS", "FWS"].includes(signature)) throw new Error("Unsupported SWF");
  let body = bytes.subarray(8);
  if (signature === "CWS") {
    const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate"));
    body = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const view = new DataView(body.buffer, body.byteOffset, body.length);
  const read = index => view.getUint16(index, true);
  const releases = new Map();
  let frame = 1;
  let insert;
  // Skip the bit-packed stage RECT, frame rate and frame count.
  let offset = Math.ceil((5 + 4 * (body[0] >> 3)) / 8) + 4;
  while (offset < body.length) {
    const header = read(offset);
    const type = header >> 6;
    let length = header & 63;
    const start = offset;
    offset += 2;
    if (length === 63) {
      length = view.getUint32(offset, true);
      offset += 4;
    }
    if (offset + length > body.length) throw new Error("Truncated SWF");
    if (type === 0) break;
    if (type === 1 && frame++ === 2) insert = start;
    if (type === 34 && buttons.has(read(offset))) { // DefineButton2
      const [name, marker] = buttons.get(read(offset));
      const first = offset + 3 + read(offset + 3);
      const end = read(first) ? first + read(first) : offset + length;
      const bodyCode = body.subarray(first + 4, end);
      if (read(first + 2) !== 8 || end > offset + length || bodyCode.at(-1) !== 0 ||
          !new TextDecoder().decode(bodyCode).includes(marker)) {
        throw new Error("Unexpected release action for " + name);
      }
      releases.set(name, bodyCode);
    }
    offset += length;
  }
  if (!insert || releases.size !== buttons.size) throw new Error("Missing game controls");
  const tag = bridgeTag(releases);
  const movie = new Uint8Array(8 + body.length + tag.length);
  movie.set([0x46, 0x57, 0x53, bytes[3]]); // FWS
  new DataView(movie.buffer).setUint32(4, movie.length, true);
  movie.set(body.subarray(0, insert), 8);
  movie.set(tag, 8 + insert);
  movie.set(body.subarray(insert), 8 + insert + tag.length);
  return movie;
}

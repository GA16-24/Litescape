// Video of the 3D view: a turntable around the build, or a timelapse of Order mode's stages.
// The camera and the stages follow the take's frame count, not the wall clock, and the recorder is paused while a
// frame renders, so a slow computer takes longer to record the same smooth video.

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
// Target under 10 MB for the longest planned take (under 19 s).
export const BITRATE = 3_500_000;
// The encoder can overshoot its bitrate; this far past it the take stops instead of filling the tab's memory.
export const MAX_BYTES = 16 * 1024 * 1024;
export const TURN_FRAMES = 12 * FPS;
const STAGE_FRAMES = 15 * FPS; // what the stages share, before the hold
const MAX_SHOTS = 120;
const HOLD = 2 * FPS;

/** The camera's offset from the target for turntable frame `i`: `off` turned about the vertical axis. */
export function turnOffset([x, y, z], i, frames = TURN_FRAMES) {
  const a = (2 * Math.PI * i) / frames; // frame `frames` would repeat frame 0, so the video loops
  const c = Math.cos(a),
    s = Math.sin(a);
  return [x * c + z * s, y, z * c - x * s];
}

/**
 * The timelapse of `n` stages as [stage, frames] shots: from stage 0 up to the finished build, then a hold on it.
 * A big build shows every few stages, so the stages take at most 500 frames.
 */
export function timelapse(n) {
  const k = Math.min(n, MAX_SHOTS);
  const per = Math.max(4, Math.min(FPS, Math.round(STAGE_FRAMES / k)));
  const shots = [];
  for (let j = 0; j < k; j++) shots.push([Math.floor((j * n) / k), per]);
  shots.push([n, HOLD]);
  return shots;
}

const TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];

/** The first video type this browser can record a canvas in, WebM first, or '' if it can't. */
export function videoType(g = globalThis) {
  if (!g.MediaRecorder?.isTypeSupported || !g.HTMLCanvasElement?.prototype.captureStream) return '';
  if (!g.CanvasCaptureMediaStreamTrack?.prototype.requestFrame) return '';
  return TYPES.find((t) => g.MediaRecorder.isTypeSupported(t)) || '';
}

/** Records `canvas` one frame at a time, `FPS` frames to the second however long each frame takes to draw. */
export function recordCanvas(canvas, type) {
  // A canvas stream stamps a WebGL frame when the GPU hands it back, which under a heavy shader pack can be after the
  // recorder paused again. Where the browser has a track to write frames to (Chromium), a frame counts as it's written.
  const gen = globalThis.MediaStreamTrackGenerator && new MediaStreamTrackGenerator({ kind: 'video' });
  const writer = gen?.writable.getWriter();
  const track = gen || canvas.captureStream(0).getVideoTracks()[0];
  const rec = new MediaRecorder(new MediaStream([track]), { mimeType: type, videoBitsPerSecond: BITRATE });
  const chunks = [];
  let bytes = 0,
    error = null,
    frames = 0,
    live = 0; // ms the recorder has run: the video's own clock
  rec.ondataavailable = (e) => {
    chunks.push(e.data);
    bytes += e.data.size;
  };
  rec.onerror = (e) => {
    error = e.error || new Error('MediaRecorder failed');
  };
  // A hidden tab stops drawing, so the frame on screen would stay in the video until the tab comes back.
  const hide = () => document.hidden && rec.state === 'recording' && rec.pause();
  document.addEventListener('visibilitychange', hide);
  rec.start(1000);
  rec.pause();
  return {
    get full() {
      return bytes > MAX_BYTES;
    },
    /**
     * Adds the next frame, which `draw` draws. The recorder is paused while it draws and runs for a frame's length
     * after, so each frame lasts as long in the video however long it took to draw.
     */
    async frame(draw) {
      if (error) throw error;
      await new Promise(requestAnimationFrame);
      draw();
      const from = performance.now();
      rec.resume();
      frames++;
      if (writer) {
        const f = new VideoFrame(canvas, { timestamp: Math.round((frames * 1e6) / FPS) });
        await writer.write(f);
        f.close();
        await new Promise((r) => setTimeout(r, (frames * 1000) / FPS - live - (performance.now() - from)));
      } else {
        // The canvas reaches the stream when the page paints, so this runs whole animation frames from resuming
        track.requestFrame();
        for (let now = from; now - from < 1000 / FPS - 2; ) now = await new Promise(requestAnimationFrame);
      }
      live += Math.min(performance.now() - from, 2000 / FPS); // a hidden tab's slow timer doesn't rush the rest
      if (rec.state === 'recording') rec.pause();
    },
    /** The video so far. */
    async stop() {
      document.removeEventListener('visibilitychange', hide);
      if (error) throw error;
      const done = new Promise((r) => {
        rec.onstop = r;
      });
      // Let the encoder finish the last frames.
      rec.resume();
      await new Promise((r) => setTimeout(r, 250));
      rec.stop();
      await done;
      writer?.close().catch(() => {});
      track.stop();
      if (error) throw error;
      const blob = new Blob(chunks, { type: rec.mimeType || type });
      if (!blob.type.startsWith('video/webm')) return blob;
      return new Blob([withDuration(new Uint8Array(await blob.arrayBuffer()))], {
        type: blob.type,
      });
    },
    cancel() {
      document.removeEventListener('visibilitychange', hide);
      if (rec.state !== 'inactive') rec.stop();
      track.stop();
    },
  };
}

const find = (buf, id, from, to) => {
  for (let i = from; i <= to - id.length; i++) if (id.every((b, k) => buf[i + k] === b)) return i;
  return -1;
};
/** An EBML size or number at `at`: [value, length in bytes], or null. */
function vint(buf, at, id = false) {
  const len = Math.clz32(buf[at]) - 23;
  if (len < 1 || len > (id ? 4 : 8) || at + len > buf.length) return null;
  let v = id ? buf[at] : buf[at] & (0xff >> len);
  for (let i = 1; i < len; i++) v = v * 256 + buf[at + i];
  return [v, len];
}

// MediaRecorder can drop frames or timestamp them late. Read the single video track's block headers,
// skipping encoded data. Both Clusters and the enclosing Segment can have unknown sizes.
function lastTimestamp(buf, at) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.length);
  let cluster = null,
    clusterEnd = 0,
    groupEnd = 0,
    last = -1;
  while (at < buf.length) {
    const start = at;
    const [id, width] = vint(buf, at, true) || [];
    if (!id) return null;
    at += width;
    const size = vint(buf, at);
    if (!size) return null;
    const [n, len] = size;
    at += len;
    const unknown = n === 2 ** (7 * len) - 1;
    if (unknown ? id !== 0x1f43b675 : at + n > buf.length) return null;
    if (id === 0x1f43b675) {
      if (groupEnd > start || (clusterEnd && clusterEnd !== Infinity && start !== clusterEnd)) return null;
      clusterEnd = unknown ? Infinity : at + n;
      cluster = null;
      continue;
    }
    if ((id === 0x1654ae6b && !clusterEnd) || id === 0xec) {
      at += n; // Tracks or Void padding
      continue;
    }
    const inGroup = start < groupEnd;
    if (at + n > clusterEnd || (inGroup && at + n > groupEnd)) return null;
    if (id === 0xa0) {
      if (inGroup) return null;
      groupEnd = at + n; // BlockGroup wraps a Block and optional side data
      continue;
    }
    if (id === 0xe7) {
      if (cluster !== null || !n || n > 6) return null;
      cluster = 0;
      for (let i = 0; i < n; i++) cluster = cluster * 256 + buf[at + i];
    } else if (id === 0xa1 || id === 0xa3) {
      // Block or SimpleBlock: track 1, signed offset from the cluster, flags, one frame (no lacing).
      if ((id === 0xa1) !== inGroup) return null;
      if (cluster === null || n < 5 || buf[at] !== 0x81 || buf[at + 3] & 6) return null;
      last = Math.max(last, cluster + view.getInt16(at + 1));
    } else if (id !== 0x75a1 && id !== 0xfb) return null; // only BlockAdditions and ReferenceBlock
    at += n;
  }
  return last < 0 ? null : last;
}

/**
 * Add a seekable duration to live WebM. The last video frame has no end timestamp, so give it one frame
 * interval at the target FPS. Leave files we can't measure alone.
 */
export function withDuration(buf) {
  // Growing Info only works when the Segment around it says "size unknown", as live recorders write it
  const seg = find(buf, [0x18, 0x53, 0x80, 0x67], 0, Math.min(buf.length, 128));
  const segSize = seg < 0 ? null : vint(buf, seg + 4);
  if (!segSize || segSize[0] !== 2 ** (7 * segSize[1]) - 1) return buf;
  const INFO = [0x15, 0x49, 0xa9, 0x66];
  const at = find(buf, INFO, seg + 4 + segSize[1], Math.min(buf.length, 256));
  const size = at < 0 ? null : vint(buf, at + 4);
  if (!size) return buf;
  const [n, len] = size;
  const body = at + 4 + len;
  if (n + 11 >= 2 ** (7 * len) - 1 || body + n > buf.length) return buf;
  if (find(buf, [0x44, 0x89], body, body + n) >= 0) return buf; // already has one
  let scale = 1e6; // TimecodeScale: nanoseconds per tick
  const tc = find(buf, [0x2a, 0xd7, 0xb1], body, body + n);
  if (tc >= 0) {
    const [l, width] = vint(buf, tc + 3) || [0];
    if (width !== 1 || l > 6 || tc + 4 + l > body + n) return buf;
    scale = 0;
    for (let i = 0; i < l; i++) scale = scale * 256 + buf[tc + 4 + i];
  }
  if (!scale) return buf;
  const last = lastTimestamp(buf, body + n);
  if (last === null) return buf;
  const head = new Uint8Array(len);
  for (let i = len - 1, v = n + 11; i >= 0; i--, v = Math.floor(v / 256)) head[i] = v & 0xff;
  head[0] |= 0x80 >> (len - 1);
  const dur = new Uint8Array(11);
  dur.set([0x44, 0x89, 0x88]);
  new DataView(dur.buffer).setFloat64(3, last + 1e9 / (FPS * scale));
  const out = new Uint8Array(buf.length + 11);
  out.set(buf.subarray(0, at + 4));
  out.set(head, at + 4);
  out.set(dur, body);
  out.set(buf.subarray(body), body + 11);
  return out;
}

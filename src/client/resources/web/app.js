import { loadImage, skinUrl, textureUrl, unpack, useLook, usePack } from './assets.js';
import { shelves, slots } from './atlas.js';
import { blockReport, reportText } from './block-report.js';
import { browserNames, importLanguage, officialLink } from './browser-names.js';
import { updateNear } from './clipping.js';
import {
  apiJson,
  ConnectionError,
  clearProgress,
  placementComplete,
  progressText,
  retryView,
  serverStatus,
  updateCounts,
} from './connection.js';
import { beats, disposeGroup, entityGroup, pickEntity } from './entities.js';
import { fileName, MAX_BYTES, SITE, texturesOf, WARN_BYTES } from './export-assets.js';
import { hashOf, showHash } from './hash.js';
import { Heads } from './heads.js';
import { demoLanguage, fmt, LANGS, lang, MC_LOCALE, pickLanguage, t, translateDom } from './i18n.js';
import { holdImeKeys } from './ime.js';
import { Iris } from './iris.js';
import { shortcutKey } from './keys.js';
import { layerQuads, layerTextures, placedQuads } from './layers.js';
import { localLists, MAX_PINS, materialChecked, pinIndex, pinTarget, shiftPins } from './local-lists.js';
import { materialClaims, materialRemaining, materialsJson, materialTickKeys } from './materials.js';
import {
  containerItems,
  entityItems,
  hasName,
  matches,
  nameLoader,
  nameOf,
  pageTitle,
  pretty,
  searchNames,
} from './names.js';
import { claim, clip, messages, recordProgress, shareEvents, statusPoll } from './notify.js';
import { ACTIVATES, FALLS, FLOATING, FLUID, LAVA } from './order.js';
import { forgetFile, keepFile, keptFile, readPack } from './pack.js';
import { blockSpan, pickVoxel } from './picking.js';
import { qr } from './qr.js';
import { bundles, itemAmounts, spongeTicks } from './quantities.js';
import { rawMaterials } from './raw.js';
import { FPS, HEIGHT, recordCanvas, TURN_FRAMES, timelapse, turnOffset, videoType, WIDTH } from './record.js';
import { redraw } from './redraw.js';
import { canReload } from './reload.js';
import { blockAt, blockXYZ, counts, eachBlock, fromBytes, fromDenseBytes, slot, topY } from './sections.js';
import {
  byOwner,
  editedPin,
  groupKey,
  groupShares,
  mergesWith,
  ownerLabel,
  primary,
  requestRows,
  suggestionCount,
} from './shares.js';
import { signAtlas, signQuads } from './signs.js';
import { applySwaps, currentSwapView, keepsData, losesData, remainingSwaps, withData } from './swap.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import * as THREE from './vendor/three.module.min.js';
import { releaseOf } from './versions.js';
import { viewMenu } from './view-menu.js';
import {
  linkedView,
  restoreCamera,
  shareable,
  snapshot,
  stopGlide,
  validView,
  viewAccount,
  viewpointKey,
  viewpointScope,
} from './viewpoints.js';
import { built, contentsLines, placedItems, problems, seek, stateShortfalls, stepFrom } from './walk.js';

import {
  crewOptions,
  refreshZones,
  sceneBounds,
  zoneBounds,
  zoneName,
  zoneOrder,
  zonePayload,
  zoneReport,
  zoneTop,
} from './zones.js';

holdImeKeys(window);

// Set when this is a page saved with Export as web page (export.js): one view and its textures, no server.
const EXPORT = globalThis.litescapeExport || null;
// Set when no game, app or server is behind the page, which shows schematic files by itself (files.js).
const FILES = !EXPORT && document.querySelector('meta[name="litescape-files"]') ? await import('./files.js') : null;
const COMPARISON = document.documentElement.hasAttribute('data-comparison') ? await import('./comparison.js') : null;
const NO_GAME = !!(EXPORT || FILES || COMPARISON);
let comparison;
if (COMPARISON) COMPARISON.setupComparison();
const FARM_TEST = document.documentElement.hasAttribute('data-farm');
if (FILES) {
  document.documentElement.classList.add('exported');
  document.getElementById('act-export').removeAttribute('data-no-export');
}
// An exported page starts workers from its packed copies of the files.
const newWorker = (file, opts) => (EXPORT ? EXPORT.worker(file) : new Worker(file, opts));

const $ = (id) => document.getElementById(id);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';
const SHIFT = isMac ? '⇧' : 'Shift';
const STATUS = {
  1: { key: 'ok', label: t('Placed correctly'), color: 'var(--ok)' },
  2: { key: 'missing', label: t('Still missing'), color: 'var(--missing)' },
  3: { key: 'wrong', label: t('Wrong block'), color: 'var(--wrong)' },
  4: { key: 'state', label: t('Wrong orientation or state'), color: 'var(--state)' },
  5: { key: 'unknown', label: t('Not loaded on the server'), color: 'var(--unknown)' },
  6: { key: 'redstone', label: t('Wrong redstone setting'), color: 'var(--redstone)' },
  7: { key: 'subst', label: t('Substituted'), color: 'var(--subst)' },
  8: { key: 'contents', label: t('Wrong contents'), color: 'var(--contents)' },
};
// Why the open build's containers weren't checked (status reply's contentsOff).
const CONTENTS_OFF = {
  placement: t('Contents not checked here. Share the build to have the server check them.'),
  server: t("Contents not checked: this server's Litescape is older."),
  share: t('Contents not checked. Update the shared copy to check them.'),
};

// Blocks a farm needs right before it's switched on: redstone parts and containers.
const ACTIVE =
  /^minecraft:(redstone_(wire|torch|wall_torch|block|lamp)|repeater|comparator|observer|(sticky_)?piston|dispenser|dropper|hopper|crafter|lever|\w+_button|\w+_pressure_plate|tripwire(_hook)?|daylight_detector|target|note_block|(powered_|detector_|activator_)?rail|slime_block|honey_block|(calibrated_)?sculk_sensor|lectern|tnt|lightning_rod|(trapped_|ender_)?chest|barrel|(\w+_)?shulker_box|(blast_)?furnace|smoker|brewing_stand|composter|jukebox|chiseled_bookshelf)$/;

const ICON = {
  pencil: '<svg class="i" viewBox="0 0 24 24"><path d="M15 5l4 4L8 20H4v-4z"/><path d="M13 7l4 4"/></svg>',
  selection:
    '<svg class="i" viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9 9h6v6H9z"/></svg>',
  placement:
    '<svg class="i" viewBox="0 0 24 24"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5"/></svg>',
  shared:
    '<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14a5.5 5.5 0 0 1 2.5 5"/></svg>',
  share:
    '<svg class="i" viewBox="0 0 24 24"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
  check: '<svg class="i" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  alert: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>',
  plug: '<svg class="i" viewBox="0 0 24 24"><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/></svg>',
  globe:
    '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.7 2.5 14.3 0 17M12 3.5c-2.5 2.7-2.5 14.3 0 17"/></svg>',
  user: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  server:
    '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M8 7.5h.01M8 16.5h.01"/></svg>',
  copy: '<svg class="i" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  cmd: '<svg class="i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  stop: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
  retry: '<svg class="i" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  folder:
    '<svg class="i" viewBox="0 0 24 24"><path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  download: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19h14"/></svg>',
  page: '<svg class="i" viewBox="0 0 24 24"><path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10z"/><path d="M14 3.5v5h5M10 13l-2 2 2 2M14 13l2 2-2 2"/></svg>',
  sparkle:
    '<svg class="i" viewBox="0 0 24 24"><path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7-5.6-1.9L10.1 9z"/></svg>',
  back: '<svg class="i" viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6"/></svg>',
  down: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>',
  up: '<svg class="i" viewBox="0 0 24 24"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>',
  chevron: '<svg class="i" viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6"/></svg>',
  sun: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  moon: '<svg class="i" viewBox="0 0 24 24"><path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/></svg>',
  lock: '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
  people:
    '<svg class="i" viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="m15.5 11.5 2 2 3.5-4"/></svg>',
  updown: '<svg class="i" viewBox="0 0 24 24"><path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/></svg>',
  settings:
    '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  swap: '<svg class="i" viewBox="0 0 24 24"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  fit: '<svg class="i" viewBox="0 0 24 24"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/></svg>',
  video:
    '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10.5 5-3v9l-5-3"/></svg>',
  camera:
    '<svg class="i" viewBox="0 0 24 24"><path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/></svg>',
  ruler:
    '<svg class="i" viewBox="0 0 24 24"><path d="m3.5 15.5 12-12 5 5-12 12z"/><path d="m7.5 11.5 2 2M10.5 8.5l2 2M13.5 5.5l2 2"/></svg>',
  layers:
    '<svg class="i" viewBox="0 0 24 24"><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/></svg>',
  filter: '<svg class="i" viewBox="0 0 24 24"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>',
  eye: '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff:
    '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>',
  sidebar:
    '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/></svg>',
  panel:
    '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/></svg>',
  window:
    '<svg class="i" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="11" rx="2"/><path d="M16 5H5a2 2 0 0 0-2 2v8"/></svg>',
};

const S = {
  demo: !NO_GAME && location.pathname === '/demo/',
  api: null, // last /api/state
  connected: null,
  stateAt: 0,
  desc: null, // {type, id}: what the user picked
  data: null, // loaded view
  loadingKey: null,
  sig: null, // signature of the loaded view's source (boxes / updated)
  status: null,
  counts: null,
  statusAt: 0,
  statusRequest: 0,
  statusSig: '',
  shortfalls: null,
  vis: null,
  layerMode: 'all',
  layerY: 0,
  layerChosen: false,
  step: 0, // Order mode: the stage to place next
  jump: false, // Order mode opened: go to the first missing block once the order is known
  filter: 'all',
  ghosts: true,
  spawn: false, // mark blocks mobs can spawn on
  spawnCount: 0, // of them, how many the last mesh found in the whole view
  iso: -1,
  hl: -1,
  matQuery: '',
  hideGot: false,
  hideItems: false, // leave entity items and container contents out of the materials list; remembered
  haveNeed: true, // the "have X, need Y" line under each material; a setting
  matMode: 'blocks', // the materials list counts blocks or raw materials
  fileQuery: '', // the Schematic files filter
  pct: new Map(), // view key -> last known build %
  busy: new Set(), // share/unshare in flight
  server: null, // key of the server picked in the switcher; null follows the one Minecraft is on
  liveKey: undefined, // the server Minecraft was on at the last poll
  access: null, // {id, access, players} sent but not yet echoed back by the server
  accessQuery: '',
  accessSel: 0,
  accessOpen: false, // the player field has focus, so its suggestions show
  scrollToAccess: false, // bring the Access panel into view once it renders
  terrain: 'faded', // captured surroundings: faded | on | off
  margin: new Map(), // placement id -> surroundings picked before sharing
  at: new Map(), // placement id -> [x, y, z] typed to move it to when sharing
  announced: new Set(), // share requests already announced with a toast
  seenServers: new Set(), // servers whose share list this page has looked at, for notifications
  answering: new Map(), // shared id -> accepted | denied, until the polled state shows the server has it
  hidden: new Set(), // "server:sharedId" hidden in this browser, for servers from before share requests
  showHidden: false,
  expanded: new Map(), // groupKey -> whether the player opened (true) or closed (false) that share group in the sidebar; 'requests' likewise
  notes: new Map(), // shared id -> notes typed but not saved yet
  portals: new Map(), // shared id -> {list} or {err} from the server's portal check, or {busy}
  linkPick: '', // the schematic picked in Connected parts to connect next
  focus: null, // {key, at}: the block a portal row's link asked the next view to look at
  pinPick: false, // while the next click in the view picks the block for a new note
  pinDraft: null, // {at, text, k}: the note being written; k is its index when editing one
  pinRetry: null, // selection in a note input removed by a rejected reload
  pinOpen: -1, // the note last gone to
  walk: null, // [x, y, z] in the world: the problem block Next or Previous last went to
  changes: null, // {key, data, err, busy, on, k}: the What changed panel of the open share; k is the change the walk is on
  farm: {}, // the farm test's last status, from the Litescape app's test server
  farmFor: '', // the view the farm settings below belong to
  farmFlip: new Set(), // "x,y,z" of levers and buttons the next farm test uses
  farmTargets: new Set(), // item ids picked as what the farm is for
  farmAfk: null, // "x,y,z" where a stand-in player waits during the test, so mobs spawn
  farmAfkOn: '', // the block the AFK spot stands on
  farmAfkBlocked: null, // { block, at } in the way of the last clicked AFK spot
  farmHot: null, // "x,y,z" of the picked block whose row the pointer or focus is on
  farmRefused: '', // the block the last click in the view couldn't pick
  farmFeed: new Map(), // "x,y,z" of a container -> item id the test keeps it full of
  pickMode: null, // 'measure', or 'afk', 'flip' or 'feed' for the farm test
  measure: [], // up to two [x, y, z] points in world coordinates
  farmTicks: 72000,
  farmBiome: 'minecraft:plains',
  farmDim: 'minecraft:overworld',
  farmAgree: false,
  preset: 'top', // the side Blueprint looked from last
  here: [], // players the server says are in the shared view now, with where they stand
  hereSig: '', // who the Here now panel last listed
  headsSig: '', // the heads last drawn, so an unchanged list doesn't redraw the view
  swaps: new Map(), // view key -> [{ from, to, n }]: blocks replaced in this window only (swap.js), n of them in the view
  submitted: new WeakMap(), // first swap -> suggestion sent from this window, even if more swaps follow
  preview: null, // a manager previews one suggestion without changing this window’s swaps
  pendingSwaps: 0,
  swapOld: false, // the server ignored the swaps, so build progress still compares with the original blocks
};

const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const pixelRatio = () => Math.min(devicePixelRatio, 2);
const renderSize = new THREE.Vector2();
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
// Blueprint's camera. Its near plane lies behind it, so orbiting it into the build never cuts blocks away.
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
let camera = persp;
let orthoH = 1; // half the height Blueprint shows at zoom 1, in blocks
const TAN = Math.tan(THREE.MathUtils.degToRad(persp.fov / 2));
const PRESETS = {
  top: [0, 1, 1e-5],
  front: [0, 0, 1],
  back: [0, 0, -1],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  bottom: [0, -1, 1e-5],
};
const SIDES = { top: 'Top', front: 'Front', back: 'Back', left: 'Left', right: 'Right', bottom: 'Bottom' }; // translated where shown
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = true;
const root = new THREE.Group();
scene.add(root);
const hlUniform = { value: -1 };
const chunkMeshes = new Map(); // mesher chunk -> its meshes, one per group that has faces
let gridHelper = null,
  boxLines = null,
  atlasTex = null;
const cursor = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }),
);
cursor.visible = false;
cursor.renderOrder = 10;
scene.add(cursor);
const nextBox = new THREE.LineSegments(
  cursor.geometry,
  new THREE.LineBasicMaterial({ color: 0x6e8bff, transparent: true, opacity: 0.95, depthTest: false }),
);
nextBox.visible = false;
nextBox.renderOrder = 10;
scene.add(nextBox);
// The problem the walk is on: bigger than the hover cursor, and drawn through the blocks in front of it.
const walkBox = new THREE.LineSegments(
  cursor.geometry,
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false }),
);
walkBox.scale.setScalar(1.15);
walkBox.visible = false;
walkBox.renderOrder = 10;
scene.add(walkBox);
// What changed since the copy of a share opened before: an outline per block, and the walk's box on the one it's on.
const changeLines = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ vertexColors: true }),
);
changeLines.visible = false;
scene.add(changeLines);
const changeBox = new THREE.LineSegments(cursor.geometry, walkBox.material.clone());
changeBox.scale.setScalar(1.15);
changeBox.visible = false;
changeBox.renderOrder = 10;
scene.add(changeBox);
// Measure's two ends and the line between them, drawn through the blocks in front like the walk's box.
const measureMat = walkBox.material.clone();
const zoneBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry()), measureMat);
zoneBox.visible = false;
zoneBox.renderOrder = 10;
scene.add(zoneBox);
const measureEnds = [0, 1].map(() => new THREE.LineSegments(cursor.geometry, measureMat));
const measureLine = new THREE.Line(new THREE.BufferGeometry(), measureMat);
for (const o of [...measureEnds, measureLine]) {
  Object.assign(o, { visible: false, renderOrder: 10, frustumCulled: false });
  scene.add(o);
}
// Blocks mobs can spawn on: a magenta square on top of each, apart from the build status colors.
const spawnMarks = new THREE.Mesh(
  new THREE.BufferGeometry(),
  new THREE.MeshBasicMaterial({
    color: 0xff2bd6,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
spawnMarks.renderOrder = 5;
root.add(spawnMarks);
const heads = new Heads();
heads.onSkin = () => {
  needsRender = true;
};
scene.add(heads.group);

function withHighlight(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHl = hlUniform;
    sh.vertexShader =
      'attribute float pid;\nvarying float vPid;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPid = pid;');
    sh.fragmentShader =
      'uniform float uHl;\nvarying float vPid;\n' +
      sh.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\nif (uHl >= 0.0 && abs(vPid - uHl) > 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.06), 0.78);',
      );
  };
  return mat;
}

// Back faces cull like the game's: the lit redstone torch's glow is an inside-out box that shows only its far walls.
const materials = [
  withHighlight(new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.5 })),
  withHighlight(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })),
  withHighlight(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      color: 0xa8bbff,
      side: THREE.DoubleSide,
    }),
  ),
];

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function applyTheme() {
  scene.background = new THREE.Color(cssVar('--scene'));
  const light = scene.background.getHSL({}).l > 0.5;
  cursor.material.color.set(light ? 0x111111 : 0xffffff);
  syncWalkBox(); // its color comes from the theme's status colors
  if (boxLines) boxLines.material.color.set(cssVar('--accent'));
  measureMat.color.set(cssVar('--accent-text'));
  if (farmMarks.children.length) renderFarmMarks();
  if (S.changes?.data) drawChanges();
  if (gridHelper) setGridColors();
  needsRender = true;
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);

const narrow = matchMedia('(max-width: 900px)'); // style.css makes the panels overlays here
let needsRender = true;
let pickQueued = false;
let inset = 0; // pixels at the stage's right edge that the floating details card covers
let take = null; // the video being recorded, which draws at its own size: { cancelled }
// Studio keeps the scene mounted. Reopening a checked copy and following file history change the selection.
let studio = null,
  studioLoad = null,
  parentSearch = null,
  pointerAim = false;
const enterStudio = document.createElement('button');
enterStudio.type = 'button';
enterStudio.id = 'studio-enter';
enterStudio.className = 'btn sm';
enterStudio.hidden = true;
enterStudio.textContent = t('Studio');
$('act-measure').before(enterStudio);
function eligibleStudio() {
  return (
    !NO_GAME &&
    !FARM_TEST &&
    S.api?.app &&
    S.desc?.type === 'file' &&
    S.data?.canSaveReplacements &&
    S.data.scope === viewScope(S.desc) &&
    S.raw?.data.sec === S.data.sec &&
    !S.data.swapped &&
    !activeSwaps().length &&
    !!S.data.revision
  );
}
function leaveStudio(next, original, isolated, stage, { resume, reload } = {}) {
  if (!$('palette').hidden) closePalette();
  studio.destroy();
  studio.bounds.set(null);
  scene.remove(studio.bounds.line);
  studio = null;
  parentSearch = null;
  setPickMode(null);
  hideHover();
  if (next) return open(next, { resume });
  if (S.desc.id === original) {
    if (stage !== null) {
      S.layerMode = 'order';
      S.step = stage;
    }
    if (isolated) S.iso = S.data.mats.findIndex((m) => m.n === isolated);
  }
  if (reload || !S.vis) {
    // Rollback may have restored the preview. Drop it before Details can export
    // anything, even if the fresh read fails. Keep this file's unfinished notes.
    S.data = S.vis = null;
    S.iso = -1;
    for (const c of [...chunkMeshes.keys()]) dropChunk(c);
    root.remove(entityMeshes);
    renderInspector();
    resize();
    return open(S.desc, { force: true });
  }
  if (S.layerMode === 'order' || S.iso >= 0) visibilityChanged();
  renderAll();
  resize();
  enterStudio.focus();
}
async function checkStudioSource(data) {
  const check = await api(
    `api/file/check?id=${encodeURIComponent(data.id)}&revision=${encodeURIComponent(data.revision)}&modified=${data.modified}`,
  );
  if (check.revision !== data.revision) throw Error(t('This file changed since you opened it'));
}
// Hold the old selection until all chunks have arrived and the checked copy still matches disk.
let studioMesh = null;
async function drawStudio(data, listing) {
  const previous = S.data;
  const token = Symbol('studio');
  S.loadingKey = token;
  const desc = listing ? { type: 'file', id: data.id } : S.desc;
  const raw = { ...data };
  const checkCopy = async () => {
    await checkStudioSource(data);
    if (studioMesh.done !== meshSeq || meshQueued) throw Error(t('This file changed since you opened it'));
  };
  let drawing = false;
  showOverlay(loadingHtml(desc));
  try {
    await show(desc, data, token, false);
    if (S.data !== data) throw Error(t('This file changed since you opened it'));
    studioMesh = Promise.withResolvers();
    drawing = true;
    await studioMesh.promise;
    drawing = false;
    if (listing) {
      await checkCopy();
      if (S.pinDraft) {
        S.pinDraft.held = true;
        lists.holdDraft(keyOf(S.desc), S.pinDraft);
      }
      resetPins();
      S.api = listing;
      S.desc = desc;
      S.sig = data.scope = raw.scope = viewScope(desc);
      S.raw = { key: keyOf(desc), data: raw };
      showHash(hashOf(desc), true);
      clearChanges();
      renderAll();
    }
  } catch (error) {
    if (S.data !== previous) {
      previous.loadToken = token;
      // A fresh worker load forgets the ranks transferred by Order. Rebuild them on demand.
      previous.build = null;
      previous.building = false;
      studioMesh = Promise.withResolvers();
      try {
        prepare(previous, previous.atlas, false, false);
        await studioMesh.promise;
      } catch (recovery) {
        S.vis = null;
        throw recovery;
      }
      // Only a failed mesh with a fully restored draft and unchanged file can offer another attempt.
      if (listing && drawing && S.vis) {
        await checkCopy();
        return { displayError: error };
      }
    }
    throw error;
  } finally {
    studioMesh = null;
    if (S.loadingKey === token) hideOverlayIfLoaded();
  }
}
function studioPreview(at, measuring) {
  cursor.visible = !!at;
  if (at) cursor.position.set(...at.map((v, i) => v - S.data.origin[i] + 0.5));
  drawMeasure(measuring && S.measure.length ? at : null);
  needsRender = true;
}
function canEnterStudio() {
  return !studio && eligibleStudio() && !S.loadingKey && S.vis && !composing() && !take && !S.pendingSwaps;
}
enterStudio.onclick = async () => {
  if (!canEnterStudio()) return;
  const before = S.data;
  try {
    if (!$('studio-css')) {
      const css = document.createElement('link');
      css.id = 'studio-css';
      css.rel = 'stylesheet';
      css.href = 'studio.css';
      document.head.append(css);
    }
    const [{ workspace }, { studioBounds }] = await Promise.all([import('./studio.js'), import('./studio-bounds.js')]);
    if (before !== S.data || !canEnterStudio()) return;
    hideHover();
    views.close();
    for (const prior of $('toasts').querySelectorAll('[data-isolation]')) prior.remove();
    const original = S.desc.id;
    const isolated = before.mats[S.iso]?.n;
    const stage = S.layerMode === 'order' ? S.step : null;
    const bounds = studioBounds(zoneBox, (toggled) => {
      needsRender = true;
      if ((toggled && SH.settings.enabled) || S.data?.nonAir > LOD_BLOCKS) remesh();
    });
    studio = workspace({
      S,
      canvas,
      t,
      esc,
      icon: ICON,
      mod: MOD,
      matIcon,
      nameOf,
      blockInfo,
      api,
      sectionsOf,
      file: () => viewName(S.desc) || S.data.name,
      fit,
      layer: setLayer,
      layerRange,
      measure: (on) => setPickMode(on ? 'measure' : null),
      endpoint: measureClick,
      preview: studioPreview,
      bounds: bounds.set,
      draw: drawStudio,
      leave: (next, options) => leaveStudio(next, original, isolated, stage, options),
      historyFile: (hash) => {
        const d = parseHash(hash);
        return d?.type === 'file' && exists(d) ? d : null;
      },
      replacing: () => !!picking,
      search: () => openPalette(''),
      picker: openSwapPicker,
      checkSource: checkStudioSource,
      error: (err) => toast(t('Studio'), err.message, { error: true }),
      grid: (on) => {
        if (gridHelper) gridHelper.visible = on;
        needsRender = true;
      },
      scale: () => (camera === ortho ? ortho.zoom / orthoH : 1 / controls.getDistance()),
      zoom: (sign) => {
        const factor = 1.15 ** sign;
        if (camera === ortho) {
          ortho.zoom *= factor;
          ortho.updateProjectionMatrix();
        } else camera.position.lerp(controls.target, 1 - 1 / factor);
        controls.update();
        needsRender = true;
      },
    });
    studio.bounds = bounds;
    scene.add(bounds.line);
    before.pendingView = null; // Keep the ranks, but don't let a delayed Details recall move the Studio camera.
    // Order and isolation belong to Details. A late order reply must not remesh a checked copy.
    if (S.iso >= 0 || stage !== null) {
      if (stage !== null) S.layerMode = 'all';
      S.iso = -1;
      S.pendingFit = false;
      visibilityChanged();
      studio.render();
    }
    resize();
  } catch (err) {
    toast(t('Studio'), err.message, { error: true });
  }
};

let turn = null; // the camera's animated turn to a side: { from, dTheta, dPhi, t0, done }
function resize() {
  if (take) return; // e.g. the details card growing with a status poll; the take resizes when it ends
  const r = $('stage').getBoundingClientRect();
  if (!r.width || !r.height) return;
  const w = studio ? 0 : $('inspector').offsetWidth; // not its rect: that moves while the card animates in
  inset = !narrow.matches && w ? w + 24 : 0; // the card, its right margin and a gutter
  $('stage').style.setProperty('--inset', `${inset}px`);
  const measure = $('measure-card').classList;
  measure.toggle('below-controls', r.width - inset < 620);
  measure.toggle('below-cube', r.height < 460 && r.width - inset >= 440);
  renderer.getSize(renderSize);
  const ratio = pixelRatio();
  const span = composing() ? previewShot(r) : 1;
  frameCamera(r.width, r.height, inset, span);
  pickQueued = true;
  needsRender = true;
  if (renderSize.x !== r.width || renderSize.y !== r.height || renderer.getPixelRatio() !== ratio) {
    // ResizeObserver runs after animation frames. Resizing clears WebGL, so draw again before this paint.
    renderer.setDrawingBufferSize(r.width, r.height, ratio);
    if (!shaderOn()) drawScene();
  }
  lodSoon(); // a block's pixels change with the canvas
}
/** Centres the view in the part of the stage left of the card, so the build doesn't hide behind it. */
function frameCamera(w, h, cut, span = 1) {
  persp.fov = THREE.MathUtils.radToDeg(2 * Math.atan(TAN * span));
  const half = orthoH * span;
  // Blueprint's frustum is the canvas's width so OrbitControls pans it at pointer speed. The shift for the card is a
  // view offset, which three scales with zoom, so the orbit centre stays mid-view however far it zooms.
  Object.assign(ortho, { left: (-half * w) / h, right: (half * w) / h, top: half, bottom: -half });
  ortho.setViewOffset(w, h, cut / 2, 0, w, h);
  if (cut) persp.setViewOffset(w + cut, h, cut, 0, w, h);
  else {
    persp.clearViewOffset();
    persp.aspect = w / h;
    persp.updateProjectionMatrix();
  }
}
new ResizeObserver(resize).observe($('stage'));
new ResizeObserver(resize).observe($('inspector'));
const orderSpace = new ResizeObserver(() => {
  const order = $('order-card');
  const space = order.offsetHeight && $('stage').getBoundingClientRect().bottom - order.getBoundingClientRect().top + 8;
  $('measure-card').style.setProperty('--order-space', `${space}px`);
});
for (const id of ['order-card', 'layers', 'cam-preset']) orderSpace.observe($(id));
controls.addEventListener('change', () => {
  if (studio) {
    studio.tools.render();
  }
  pickQueued = true;
  needsRender = true;
  if (camera === ortho) syncPreset();
  else updateNear(camera, controls.getDistance());
  lodSoon();
});
function frame(now) {
  requestAnimationFrame(frame);
  if (take) return; // the take draws its own frames
  if (turn) {
    const k = Math.max(0, Math.min(1, (now - turn.t0) / 350)),
      e = k * k * (3 - 2 * k),
      f = turn.from;
    camera.position
      .copy(controls.target)
      .add(new THREE.Vector3().setFromSphericalCoords(f.radius, f.phi + turn.dPhi * e, f.theta + turn.dTheta * e));
    if (k === 1) {
      const { done } = turn;
      turn = null;
      done();
    }
  }
  controls.update();
  const shaded = shaderOn();
  if ($('gl-iris').hidden === shaded) syncShaderView(); // e.g. the loading overlay just went away
  farmTagLayer.hidden = pinLayer.hidden = shaded; // the marks are drawn in the plain view only
  if (!shaded && renderer.getPixelRatio() !== pixelRatio()) resize();
  if (!shaded && heads.update(now)) needsRender = pickQueued = true;
  if (pickQueued) {
    pickQueued = false;
    if (lastMouse) pick();
  }
  if (shaded) {
    renderIris(now);
    return;
  }
  if (needsRender) drawScene();
}

function drawScene() {
  needsRender = false;
  renderer.render(scene, camera);
  placeFarmTags();
  placePins();
  syncCube();
}

/** The per-block quads block entities add: layers (banner patterns, sherds), sign text and what campfires and shelves show. */
function blockEntityQuads(data) {
  const out = layerQuads(data);
  // Campfires and shelves have no layers or text, so they never share a block with either.
  for (const [i, q] of placedQuads(data, data.atlas)) out.set(i, q);
  const tex = data.tex.findIndex((t) => t.id === 'litescape:signs');
  // A sign has no layers and a banner or pot no text, so the two never share a block.
  if (data.signSlots && tex >= 0) for (const [i, q] of signQuads(data, data.signSlots, tex)) out.set(i, q);
  return out;
}

async function buildAtlas(tex) {
  const imgs = await Promise.all(tex.map((t) => t.img ?? loadImage(t.id))); // img: one painted here (signs.js)
  // Without the game (or in a page exported without it), the images can be another size than the view was recorded with.
  const noGame = !!S.api?.look;
  const size = noGame ? slots(tex, imgs, Math.min(4096, renderer.capabilities.maxTextureSize)) : tex;
  const at = shelves(size);
  const c = document.createElement('canvas');
  c.width = at.width;
  c.height = at.height;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const rects = new Float32Array(tex.length * 4);
  const whole = new Float32Array(tex.length * 4); // each slot stretched to its whole image, which looks' UVs are within
  tex.forEach((t, i) => {
    const [x, y] = at.pos[i];
    const img = imgs[i];
    const { w, h } = size[i];
    const px = img && noGame ? img.width / t.w : 1; // the image's pixels to one of the view's
    if (img) {
      g.imageSmoothingEnabled = w < t.w * px;
      // The first frame of animated strips, over a border of its own edges: sampling at a block's edge can land just outside.
      g.drawImage(img, 0, 0, t.w * px, t.h * px, x - 1, y - 1, w + 2, h + 2);
      g.clearRect(x, y, w, h);
      g.drawImage(img, 0, 0, t.w * px, t.h * px, x, y, w, h);
    } else {
      // A block the open look has no texture for is only unfinished; in the game's look something is wrong.
      const plain = noGame || t.id === 'litescape:unknown';
      g.fillStyle = plain ? '#8a8a8a' : '#f0f';
      g.fillRect(x - 1, y - 1, t.w + 2, t.h + 2);
      g.fillStyle = plain ? '#7e7e7e' : '#000';
      g.fillRect(x, y, t.w / 2, t.h / 2);
      g.fillRect(x + t.w / 2, y + t.h / 2, t.w / 2, t.h / 2);
    }
    rects.set([x / c.width, y / c.height, (x + w) / c.width, (y + h) / c.height], i * 4);
    const [fw, fh] = img ? [(img.width * w) / (t.w * px), (img.height * h) / (t.h * px)] : [w, h];
    whole.set([x / c.width, y / c.height, (x + fw) / c.width, (y + fh) / c.height], i * 4);
  });
  return { canvas: c, rects, whole };
}

/** A downloaded view's blocks in sections, however they came: read on this page, as bytes from the desktop app, or
 * one per position in base64 from the mod and an exported page. */
async function sectionsOf(d) {
  if (d.blocks?.at instanceof Int32Array) return d.blocks;
  let buf;
  if (d.sections) {
    const r = await fetch(d.sections);
    if (!r.ok) throw new Error(t((await r.json().catch(() => ({}))).error || `${r.status} ${r.statusText}`));
    buf = await r.arrayBuffer();
  }
  try {
    return buf ? fromBytes(d.size, buf) : fromDenseBytes(d.size, b64(d.blocks).buffer);
  } catch (err) {
    if (!(err instanceof RangeError) && err.name !== 'InvalidCharacterError') throw err;
    const failure = new Error(t("Couldn't read {name}.", { name: d.name || t('Untitled') }), { cause: err });
    failure.invalidDense = !d.sections;
    throw failure;
  }
}

function b64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const dims = (s) => `${s[0]}×${s[1]}×${s[2]}`;
const boxSize = (boxes) => {
  const u = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const b of boxes)
    for (let i = 0; i < 3; i++) {
      u[i] = Math.min(u[i], b[i], b[i + 3]);
      u[i + 3] = Math.max(u[i + 3], b[i], b[i + 3]);
    }
  return [u[3] - u[0] + 1, u[4] - u[1] + 1, u[5] - u[2] + 1];
};
const keyOf = (d) => (d ? `${d.type}:${d.id || ''}` : '');

// Servers: the one Minecraft is on is live; any other shows the shared list saved when you were last there.
const viewServer = () => S.server || S.api?.server?.key || S.api?.servers?.[0]?.key || '';
const isLive = () => !!S.api?.inWorld && S.api.server?.key === viewServer();
const serverInfo = (key = viewServer()) => {
  const saved = S.api?.servers?.find((s) => s.key === key);
  return S.api?.server?.key === key ? { ...saved, ...S.api.server } : saved;
};
const sharedList = () => (isLive() ? S.api.shared : serverInfo()?.shared) || [];
const findShared = (id) => sharedList().find((s) => s.id === id);
// Someone else's share is a request until you accept or deny it. A server from before requests sends no answer, so Hide stays in this browser.
const answerOf = (s) => S.answering.get(s.id) || s.answer;
const isHidden = (s) => (s.answer ? answerOf(s) === 'denied' : S.hidden.has(`${viewServer()}:${s.id}`));
const isPending = (s) => !s.mine && s.access !== 'private' && answerOf(s) === 'pending';
// The shares you hid that this page can show again.
const denied = () => (isLive() && !readOnly ? sharedList().filter((s) => s.answer && isHidden(s)) : []);
// The share requests the sidebar lists, waiting for an answer.
const requests = () => (isLive() && !S.api.app ? sharedList().filter(isPending) : []);
function setHidden(id, on) {
  S.hidden[on ? 'add' : 'delete'](`${viewServer()}:${id}`);
  try {
    localStorage.setItem('litweb.hidden', JSON.stringify([...S.hidden]));
  } catch {}
  renderNav();
}
async function answer(id, accept) {
  const share = findShared(id);
  const wasPending = share && isPending(share);
  S.answering.set(id, accept ? 'accepted' : 'denied');
  renderNav();
  renderInspector();
  try {
    await api(`api/answer?id=${encodeURIComponent(id)}&accept=${accept}`, { method: 'POST' });
    if (!accept)
      toast(t('Hidden from your list'), share?.name, {
        action: wasPending ? t('Accept') : t('Undo'),
        run: () => answer(id, true),
      });
  } catch (err) {
    S.answering.delete(id);
    toast(t("Couldn't answer the share request"), err.message, { error: true });
  }
  renderNav();
  renderInspector();
}
const monogram = (name, key) =>
  `<span class="mono" style="--h:${[...key].reduce((x, ch) => (x * 31 + ch.charCodeAt(0)) % 360, 7)}" aria-hidden="true">${esc((name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function api(path, opts) {
  if (EXPORT) {
    // The page's one view and its state; everything else needs Litescape in Minecraft.
    const body = path === 'api/state' ? EXPORT.state : path.startsWith('api/view?') ? EXPORT.view : null;
    if (!body) throw new Error(t('Not available in an exported page'));
    return structuredClone(body); // open() adds its own fields to the view
  }
  if (FILES) return FILES.api(path);
  return apiJson(fetch(path, opts), t, S.api?.app);
}

const worker = newWorker('mesher.js');
let meshSeq = 0;
let meshGen = 0; // the mesher's load: results for an earlier one are another view's
let meshed = new Set(); // chunks sent since that load
function dropArray() {
  this.array = null;
}
// A restored WebGL context has none of the meshes, and the page no longer has their vertices to send again.
canvas.addEventListener('webglcontextrestored', () => {
  for (const c of [...chunkMeshes.keys()]) dropChunk(c);
  meshed = new Set();
  worker.postMessage({ type: 'redraw' });
  remesh();
});
/** The positions in a view's box, air included. */
const cells = (d) => d.size[0] * d.size[1] * d.size[2];
function dropChunk(c) {
  for (const m of chunkMeshes.get(c) || []) {
    root.remove(m);
    m.geometry.dispose();
  }
  chunkMeshes.delete(c);
}
worker.onmessage = (e) => {
  const m = e.data;
  if (m.gen !== meshGen || !S.data) return;
  const superseded = m.seq !== meshSeq || (S.loadingKey && S.loadingKey !== S.data.loadToken);
  if (m.failed) {
    if (superseded) return; // a newer request may fit; the mesher draws every chunk again for it
    if (studioMesh) return studioMesh.reject(Error(t("Couldn't load this view")));
    if (S.layerMode === 'single' || S.data.size[1] === 1) {
      S.data = null;
      clearScene();
      renderAll();
      return showError(
        S.desc,
        t('This build shows too many blocks at once for this device. Try a smaller part of it, or the Litescape app.'),
      );
    }
    toast(t('Too many blocks to show at once'), t('Litescape shows one layer of this build instead.'), {
      icon: ICON.alert,
    });
    // The top layer of the box is often sky: start on the highest one with blocks.
    return setLayer(
      'single',
      zones?.bounds ? zoneTop(S.data, zones.bounds, S.iso) : topY(S.data.sec, (p) => !S.data.palette[p]?.air),
    );
  }
  if (m.vis) {
    S.vis = m.vis; // sent only when what shows changes, in order, so the last one is current
    pickQueued = true;
    if (!studioMesh) studio?.changed();
    syncPins(); // markers need to know which blocks show
    spawnMarks.geometry.dispose();
    spawnMarks.geometry = new THREE.BufferGeometry();
    if (m.spawn) spawnMarks.geometry.setAttribute('position', new THREE.BufferAttribute(m.spawn, 3));
    spawnMarks.visible = !!m.spawn;
    if (S.spawn && S.spawnCount !== m.spawnTotal) {
      S.spawnCount = m.spawnTotal;
      renderInspector();
    }
    return;
  }
  // Every chunk is applied, even from an older request: the mesher only sends again the ones that changed since.
  for (const { c, at, groups } of m.chunks) {
    dropChunk(c);
    meshed.add(c);
    SH.meshReady = m.iris;
    if (m.iris) {
      for (const k of [...chunkMeshes.keys()]) dropChunk(k);
      iris.setMesh(groups);
      continue;
    }
    const list = [];
    groups.forEach((g, i) => {
      if (!g.idx.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2, true));
      geo.setAttribute('color', new THREE.BufferAttribute(g.col, 3, true));
      geo.setAttribute('pid', new THREE.BufferAttribute(g.pid, 1));
      geo.setIndex(new THREE.BufferAttribute(g.idx, 1));
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(g.sphere), g.sphere[3]);
      // The graphics card keeps the only copy: nothing reads a chunk's vertices back (picking walks the blocks).
      for (const a of [...Object.values(geo.attributes), geo.index]) a.onUpload(dropArray);
      const mesh = new THREE.Mesh(geo, materials[i]);
      mesh.position.fromArray(at);
      mesh.scale.setScalar(1 / 256); // the mesher's POS_SCALE
      mesh.renderOrder = i;
      root.add(mesh);
      list.push(mesh);
    });
    if (list.length) chunkMeshes.set(c, list);
  }
  // Chunks the view no longer has, after a reload or a swap made it smaller.
  if (m.done) for (const k of [...chunkMeshes.keys()]) if (!meshed.has(k)) dropChunk(k);
  needsRender = true;
  if (superseded) return;
  syncShaderView();
  if (S.pendingFit) {
    S.pendingFit = false;
    frameBlocks();
    comparison?.start();
  }
  focusBlock();
  if (studioMesh) {
    if (m.done && !meshQueued && S.vis) {
      studioMesh.done = m.seq;
      studioMesh.resolve();
    }
    return;
  }
  hideOverlayIfLoaded();
  if (m.done && !meshQueued) {
    meshesShown++;
    // History opens the file through the normal viewer. Only resume Studio for that exact load.
    if (studioLoad && studioLoad === S.data.loadToken) {
      studioLoad = null;
      enterStudio.onclick();
    }
  }
};

// The light that spawn marks and shader packs work out takes 7 bytes for every position of the box, air included.
const LIGHT_MAX = FILES ? 2 ** 25 : 2 ** 27;
const lightFits = () => !S.data || cells(S.data) <= LIGHT_MAX;

// 132 bytes a face, and the graphics card keeps its own copy: past this a web page risks being closed by the browser.
const MAX_FACES = !FILES ? Infinity : matchMedia('(pointer: coarse)').matches ? 2e6 : 8e6;

let meshQueued = false;
function remesh() {
  if (meshQueued || !S.data) return;
  meshQueued = true;
  requestAnimationFrame(() => {
    meshQueued = false;
    if (!S.data) return; // another view is loading
    const [y0, y1] = layerRange();
    showEntities(y0, y1, S.layerMode === 'order');
    worker.postMessage({ type: 'mesh', seq: ++meshSeq, opts: meshOpts() });
    setGridY(y0);
  });
}

function meshOpts() {
  const [y0, y1] = layerRange();
  const order = S.layerMode === 'order' ? steps() : null;
  return {
    y0,
    y1,
    step: order ? (order.ranks?.[S.step] ?? S.step) : -1,
    steps: order ? S.data.build.values.length : 0,
    filter: S.status && !order ? S.filter : 'all',
    ghosts: S.ghosts,
    iso: order ? -1 : S.iso,
    spawn: S.spawn && lightFits(),
    terrain: S.data?.previewRadius ? 'faded' : S.terrain,
    status: S.status,
    statusVer: S.statusVer,
    zone: zones?.bounds,
    iris: shaderWanted(),
    separateAo: !!iris?.separateAo,
    maxFaces: MAX_FACES,
    studio: !!studioMesh,
    detail: studio?.bounds.box,
    eye: camera.position.toArray(),
    ...lodView(),
  };
}

// Builds of more blocks than this draw far chunks coarse (mesher.js LOD_PX), from how many pixels a block takes.
const LOD_BLOCKS = 4e6;
function lodView() {
  if (!(S.data?.nonAir > LOD_BLOCKS)) return {};
  const h = canvas.clientHeight || 1;
  if (camera === ortho) return { lod: true, px: (h * ortho.zoom) / (ortho.top - ortho.bottom) };
  return { lod: true, pxAt1: h / (2 * Math.tan((persp.fov * Math.PI) / 360)) };
}
// Once the camera settles, the mesher redraws only the chunks that turn coarse or fine.
let lodTimer = 0;
function lodSoon() {
  if (!(S.data?.nonAir > LOD_BLOCKS)) return;
  clearTimeout(lodTimer);
  lodTimer = setTimeout(() => {
    if (S.data && !meshQueued && !studioMesh) worker.postMessage({ type: 'mesh', seq: ++meshSeq, opts: meshOpts() });
  }, 250);
}

let entityMeshes = new THREE.Group();
const entityTex = new Map(); // URL -> THREE.Texture, or null when there's nothing there
let redrawEntities;
function spriteTexture(sprite) {
  const url = textureUrl(sprite);
  if (!url) return null;
  if (!entityTex.has(url)) {
    const tex = new THREE.Texture();
    loadImage(sprite).then((img) => {
      if (img) {
        tex.image = img;
        tex.needsUpdate = needsRender = true;
      } else {
        entityTex.set(url, null);
        if (S.data) redrawEntities(); // as dots
      }
    });
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    entityTex.set(url, tex);
  }
  return entityTex.get(url);
}

/** Entities in the shown layers; build order, an isolated material and the progress filters are about blocks only. */
function showEntities(y0, y1, order) {
  redrawEntities = () => showEntities(y0, y1, order);
  const d = S.data;
  root.remove(entityMeshes);
  disposeGroup(entityMeshes);
  const hidden = COMPARISON || zones?.focus || order || S.iso >= 0 || (S.status && S.filter !== 'all');
  const keep = (e) => {
    const y = Math.floor(e.pos[1] - d.origin[1] + 1e-6);
    return y >= y0 && y <= y1;
  };
  entityMeshes = entityGroup(hidden ? [] : d.entities || [], d.origin, {
    icons: d.icons,
    frames: d.frames,
    looks: d.looks,
    atlas: { map: atlasTex, rects: d.rects },
    texture: spriteTexture,
    keep,
  });
  root.add(entityMeshes);
  pickQueued = true;
  needsRender = true;
}

function layerRange() {
  const top = S.data.size[1] - 1;
  if (S.layerMode === 'all' || S.layerMode === 'order') return [0, top];
  if (S.layerMode === 'single') return [S.layerY, S.layerY];
  return [0, S.layerY];
}

// The build order of a big view takes seconds, so it's worked out off the page's thread.
const orderWorker = newWorker('order.js', { type: 'module' });
const orderJobs = new Map(); // job id -> the view it's for
let orderSeq = 0;
orderWorker.onmessage = (e) => {
  const d = orderJobs.get(e.data.id);
  orderJobs.delete(e.data.id);
  if (d !== S.data) return;
  d.build = e.data;
  worker.postMessage({ type: 'order', rank: e.data.rank }, [e.data.rank.buffer]);
  S.step = S.jump ? firstToDo() : Math.min(S.step, steps().values.length);
  S.jump = false;
  const pending = d.pendingView;
  d.pendingView = null;
  if (pending && !take && d.scope === S.sig && (!S.loadingKey || d.loadToken === S.loadingKey)) {
    if ((!pending.shared || publicShare(S.desc.id)) && validView(pending.view, d)) return restoreView(pending.view);
  }
  if (S.layerMode !== 'order') return;
  if (d.walkStage) walkStage();
  renderLayers();
  remesh();
};

/** The open view's survival build order, or null while the worker works it out the first time Order mode asks. */
function steps() {
  const d = S.data;
  if (!d.build && !d.building) {
    d.building = true;
    const id = ++orderSeq;
    orderJobs.set(id, d);
    const [sx, sy, sz] = d.size;
    const palette = d.palette.map((e) => e && { n: e.n, p: e.p, air: e.air, t: e.t });
    orderWorker.postMessage({ id, sx, sy, sz, blocks: d.sec, palette });
  }
  if (d.build && zones?.bounds) {
    if (zones.order?.source !== d.build) zones.order = { source: d.build, ...zoneOrder(d.build, d.size, zones.bounds) };
    return zones.order;
  }
  return d.build || null;
}

/** The first stage with a block that isn't placed correctly yet, or 0 without build progress. */
function firstToDo() {
  const { order, starts, values } = steps();
  if (!S.status) return 0;
  const k = order.findIndex((i) => S.status[i] >= 2 && S.status[i] <= 4);
  return k < 0 ? values.length : starts.findIndex((s) => s > k) - 1;
}

// The desktop app can show a view in another window. A browser has tabs for that, so there it isn't offered.
const canPopOut = !!window.litescape?.openWindow;
const popKey = (e) => canPopOut && (isMac ? e.metaKey : e.ctrlKey);
async function openInNewWindow(desc) {
  if (!(await window.litescape.openWindow(hashOf(desc))))
    toast(t("Can't open another window"), t('Close one first. Each window draws its build on the graphics card.'), {
      error: true,
    });
}

function viewUrl(desc) {
  const saved = desc.type === 'shared' && !isLive() ? `&server=${encodeURIComponent(viewServer())}` : '';
  return `api/view?type=${desc.type}&id=${encodeURIComponent(desc.id || '')}${saved}`;
}

const labels = nameLoader(readNames);
async function readNames() {
  const code = MC_LOCALE[lang];
  if (EXPORT || FILES) return browserNames(code, EXPORT?.names[lang], EXPORT?.names.en);
  if (location.protocol === 'litescape-app:') return api(`api/names?lang=${code}&search`);
  const get = (locale) => api(`api/names?lang=${locale}`).catch(() => null);
  const [names, english] = await Promise.all([get(code), lang === 'en' ? null : get(MC_LOCALE.en)]);
  return { names, english };
}

/** Opens a view. `replace` is for one the player didn't pick, so it adds no history entry for Back to return to. */
async function open(desc, { force = false, replace = false, radius = null, resume = false, retry = false } = {}) {
  if (!desc) return;
  if (studio) {
    showHash(hashOf(S.desc), false);
    if (!force && keyOf(desc) !== keyOf(S.desc)) studio.action('exit', desc);
    return;
  }
  if (!force) FILES?.cancelAutoOpen();
  const { at, viewpoint, ...view } = desc;
  desc = view;
  const key = keyOf(desc);
  const changedView = key !== keyOf(S.desc);
  S.desc = desc;
  S.focus = at && { key, at };
  // A page with one view has nothing to name, and an exported one may not inside a frame.
  if (!EXPORT && !FILES?.single) showHash(hashOf(desc), changedView && !replace);
  if (narrow.matches && !force && !replace) toggle('sidebar', false); // it covers the view
  if (!force && !changedView && S.data && !S.loadingKey) {
    if (viewpoint) return followView(viewpoint);
    return focusBlock();
  }
  if (changedView) {
    S.preview = null;
    // Picking in the view belongs to the view it started in
    S.farmAfkBlocked = null;
    S.farmRefused = '';
    S.farmHot = null;
    clearProgress(S);
    S.iso = -1;
    S.layerMode = 'all';
    S.data = null;
    meshSeq++; // what the worker is still drawing is the previous view's
    S.vis = null; // never show the previous view's blocks under the new name
    hlUniform.value = -1;
    clearScene();
    renderInspector();
  }
  const scope = viewScope(desc);
  S.sig = scope;
  renderNav();
  renderTop();
  clearChanges(); // a reload may bring another version
  const token = Symbol(key);
  studioLoad = resume ? token : null;
  S.loadingKey = token;
  if (!retry || changedView) S.pinRetry = null;
  else if (S.pinRetry) S.pinRetry.token = token;
  const big = S.data && !changedView;
  if (desc.type === 'file' && S.data?.swapped) renderInspector(); // Disable Save while the old palette is visible.
  if (S.connected === false) {
    retryView(S);
    if (!S.data) return readOnly ? showUnpaired() : showOffline();
    return;
  }
  showOverlay(loadingHtml(desc), big);
  try {
    const local = radius !== null;
    const url = viewUrl(desc) + (local ? `&margin=${radius}` : '');
    const [data] = await Promise.all([api(url), labels.load()]);
    if (S.loadingKey !== token) return;
    if (local) {
      if (radius && !data.previewRadius) data.previewUnavailable = true;
      data.recipes = S.raw.data.recipes;
    }
    data.sec = await sectionsOf(data);
    if (S.loadingKey !== token) return;
    delete data.blocks; // the sections hold them; a box of air would cost as much as its blocks
    delete data.sections;
    data.scope = scope;
    S.raw = { key, data: { ...data } }; // as downloaded, for swaps to start from again
    await show(desc, data, token, changedView, local);
    if (viewpoint && S.data === data && token === S.loadingKey) followView(viewpoint);
  } catch (err) {
    if (S.loadingKey !== token) return;
    if (S.data && FILES?.recoverReload(err, toast)) return hideOverlayIfLoaded();
    if (retryView(S, err)) {
      if (S.data) return hideOverlayIfLoaded();
      return setLoadingText(`${t("Couldn't load this view")} · ${t('Retrying…')}`);
    }
    // Undo must not redraw the previous download over a failed reload. Keep the swaps for a valid retry.
    if (err.invalidDense && S.data) {
      const input = document.activeElement;
      if (input?.id === 'pin-text' && S.pinDraft && S.data.scope === scope && looking()) {
        S.pinRetry = {
          draft: S.pinDraft,
          text: input.value,
          range: [input.selectionStart, input.selectionEnd, input.selectionDirection],
        };
      }
      S.raw = null;
      S.data = null;
      S.vis = null;
      clearProgress(S);
      clearScene({ keepPinDraft: true });
      renderAll();
    }
    if (S.pinRetry) S.pinRetry.token = null;
    showError(desc, err.message, err);
  }
}

/** Applies `swaps` to a downloaded view, with the swapped-in blocks' looks and recipes; the palette indices each changed. */
async function withSwaps(data, swaps) {
  const blocks = new Map(await Promise.all(swaps.map(async ({ to }) => [to, await blockInfo(to)])));
  const changed = applySwaps(data, swaps, blocks);
  // raw materials break down the swapped-in blocks too
  if (data.recipes) {
    const items = Object.assign({}, ...swaps.map(({ to }) => blocks.get(to).recipes?.items), data.recipes.items);
    data.recipes = { ...data.recipes, items };
  }
  return changed;
}

/** Draws a downloaded view, with the swaps made in this window for it. */
async function show(desc, data, token, changedView, local = false) {
  data.spongeTicks = spongeTicks(data, !!FILES);
  data.tex = data.tex.slice(); // S.raw keeps the downloaded list
  const swaps = activeSwaps();
  if (swaps.length) {
    const original = data.palette;
    const changed = await withSwaps(data, swaps);
    if (S.loadingKey !== token) return;
    if (desc.type === 'shared' || FARM_TEST) data.swapList = swaps;
    if (desc.type === 'shared') data.lost = losesData(data, original);
    const count = counts(data.sec, original.length);
    changed.forEach((idx, k) => {
      swaps[k].n = idx.reduce((a, i) => a + count[i], 0);
    });
    data.swapped = data.palette.reduce((a, e, i) => {
      if (e === original[i]) return a;
      // A chain of replacements can return to the saved block and all its properties.
      if (FARM_TEST && e.n === original[i].n && e.p === original[i].p) return a;
      return a + count[i];
    }, 0);
  }
  setLoadingText(t('Loading textures…'));
  await OWN.ready;
  if (OWN.on) await unpack([...texturesOf(data), 'minecraft:font/ascii']);
  // Textures only block-entity layers (banner patterns, sherds) and recorded looks use, sized from their images.
  // One that doesn't load is left out, so what uses it is skipped rather than drawn as the missing-texture pattern.
  for (const [id, img] of await Promise.all(layerTextures(data).map(async (id) => [id, await loadImage(id)])))
    if (img) data.tex.push({ id, w: img.width, h: img.height });
  // Sign text is painted into a canvas that goes into the atlas like a texture (signs.js).
  // The text gets the room the GPU's largest texture has left once the blocks' textures are packed beside it.
  const room = renderer.capabilities.maxTextureSize - shelves([...data.tex, { w: 2048, h: 0 }]).height;
  const signs = signAtlas(data, data.signs ? await loadImage('minecraft:font/ascii') : null, Math.min(2048, room));
  if (signs) data.tex.push({ id: 'litescape:signs', w: signs.canvas.width, h: signs.canvas.height, img: signs.canvas });
  data.signSlots = signs?.slots;
  const atlas = await buildAtlas(data.tex);
  if (S.loadingKey !== token) return;
  setLoadingText(t('Building mesh…'));
  data.loadToken = token;
  if (local) {
    // The camera and layer use coordinates relative to the volume, whose corner moves with the radius.
    const shift = new THREE.Vector3(...S.data.origin).sub(new THREE.Vector3(...data.origin));
    camera.position.add(shift);
    controls.target.add(shift);
    S.layerY += shift.y;
    if (S.layerMode === 'order' || S.layerY < 0 || S.layerY >= data.size[1]) {
      S.layerMode = 'all';
      S.layerY = data.size[1] - 1;
      S.layerChosen = false;
    }
    S.pendingFit = false;
    S.filter = 'all';
    S.iso = -1;
    S.jump = false;
    S.walk = null;
    syncWalkBox();
  }
  prepare(data, atlas, !local && (changedView || !S.data || String(S.data.size) !== String(data.size)), local);
  if (local) {
    // A poll still in flight for the previous volume will discard its reply.
    clearTimeout(statusTimer);
    statusTimer = setTimeout(pollStatus, 2000);
  } else if (desc.type !== 'selection' && desc.type !== 'file') pollStatus(true);
}

function prepare(data, atlas, refit, local) {
  views.close();
  const mids = new Map(),
    tmids = new Map();
  data.mats = []; // material groups by block id
  data.tmats = []; // the same for captured surroundings, which aren't part of the build
  data.palette.forEach((e, i) => {
    if (!e || e.air) return;
    e.t = i >= (data.terrainFrom ?? Infinity);
    e.act = !e.t && ACTIVE.test(e.n);
    const [ids, list] = e.t ? [tmids, data.tmats] : [mids, data.mats];
    if (!ids.has(e.n)) {
      ids.set(e.n, list.length);
      list.push({ n: e.n, item: e.i || e.n, stack: e.stack, name: nameOf(e.n), pal: [], icon: null });
    }
    e.mid = ids.get(e.n);
    list[e.mid].pal.push(i);
  });
  data.missingNames = data.mats.some((m) => !hasName(m.n));
  data.needLanguage = data.mats.some((m) => m.n.startsWith('minecraft:') && !hasName(m.n)) && labels.recovery;
  nameHelp(data);
  data.itemAmount = itemAmounts(data);
  data.emats = entityItems(data.entities).map(([id, total]) => ({
    id,
    name: nameOf(id),
    total,
    sprite: data.icons?.[id],
  }));
  // What the schematic's chests, barrels and hoppers hold, for filling them once built.
  data.cmats = containerItems(data.contents).map(([id, total, sprite, name]) => ({
    id: id ?? name,
    item: id,
    name,
    total,
    sprite,
    box: true,
  }));
  data.atlas = atlas;
  data.rects = Object.fromEntries(data.tex.map((t, i) => [t.id, [...atlas.whole.subarray(i * 4, i * 4 + 4)]]));
  if (S.iso >= 0) {
    const only = S.data?.mats[S.iso]?.n;
    S.iso = data.mats.findIndex((m) => m.n === only); // the new copy lists its materials in another order
  }
  // A rate-limited poll can leave progress for the other palette on screen after preview or Cancel.
  if (S.data?.swapList !== data.swapList) clearProgress(S);
  S.data = data;
  if (local && S.statusSig) {
    S.status = withSurroundings(b64(S.statusSig));
    S.statusVer = (S.statusVer || 0) + 1;
  } else {
    S.statusSig = '';
    if (S.status && S.status.length !== cells(data)) S.status = null;
  }
  if (S.layerY > data.size[1] - 1 || refit) {
    S.layerY = data.size[1] - 1;
    S.layerChosen = false;
  }

  // Recorded entity looks draw from the atlas, so they go with it until remesh() places them again.
  root.remove(entityMeshes);
  disposeGroup(entityMeshes);
  entityMeshes = new THREE.Group();
  // Each chunk's UVs belong to the atlas it was built with.
  if (studio) for (const c of [...chunkMeshes.keys()]) dropChunk(c);
  if (atlasTex) atlasTex.dispose();
  atlasTex = new THREE.CanvasTexture(atlas.canvas);
  atlasTex.magFilter = THREE.NearestFilter;
  atlasTex.minFilter = THREE.NearestFilter;
  atlasTex.generateMipmaps = false;
  atlasTex.flipY = false;
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  materials.forEach((m) => {
    m.map = atlasTex;
    m.needsUpdate = true;
  });
  iris?.setAtlas(atlas.canvas);

  const pal = data.palette.map(
    (e) =>
      e && {
        air: e.air,
        t: !!e.t,
        opaque: !!e.opaque,
        selfCull: !!e.selfCull,
        mid: e.t ? -1 : (e.mid ?? -1),
        f: e.f || null,
        light: e.light || 0,
        spawnOn: !!e.spawnOn,
        spawnIn: e.air || !!e.spawnIn,
        open: e.air || (e.open ?? !!e.spawnIn),
        q: new Float32Array((e.q || []).flat()),
      },
  );
  meshed = new Set();
  S.vis = null; // laid out by the old sections until the mesher sends the new one
  hideHover();
  worker.postMessage({
    type: 'load',
    sx: data.size[0],
    sy: data.size[1],
    sz: data.size[2],
    gen: ++meshGen,
    blocks: data.sec,
    pal,
    rects: atlas.rects,
    spawnRule: data.spawnRule,
    extra: blockEntityQuads(data),
  });
  sendEnt();
  if (COMPARISON) {
    comparison?.dispose();
    comparison = COMPARISON.comparisonView(data.comparison, {
      scene,
      fit,
      t,
      esc,
      cssVar,
      icons: ICON,
      lang,
      focus(local) {
        changeBox.position.set(...local).addScalar(0.5);
        changeBox.material.color.copy(cursor.material.color);
        changeBox.visible = true;
        focusCenter(changeBox.position);
      },
    });
    for (const mat of materials) mat.color.setScalar(0.36);
  }
  buildHelpers(data);
  countMaterials();
  data.legacyTicks = materialTickKeys(data);
  data.blockReport = blockReport(data);
  if (refit) S.pendingFit = true;
  if (refit && data.nonAir > LOD_BLOCKS) frameBlocks(); // so the first chunks are coarse or not from where the camera ends up
  remesh();
  renderAll();
  renderMeasure();
  renderFarmMarks();
}

function viewSig(desc) {
  const a = S.api;
  if (!a || !desc) return null;
  if (desc.type === 'selection') return a.selection ? a.selection.name + JSON.stringify(a.selection.boxes) : null;
  if (desc.type === 'file') {
    if (FILES) return ''; // Imported files already include the content digest in their id, even after a timestamp change.
    return String(a.files?.find((f) => f.id === desc.id)?.modified ?? ''); // saved again in Litematica
  }
  if (desc.type === 'placement') {
    const p = (a.placements || []).find((x) => x.id === desc.id);
    return p ? JSON.stringify(p.boxes) : null;
  }
  const s = findShared(desc.id);
  return s ? `${isLive()}:${s.updated}:${s.captured || 0}` : null; // joining its server swaps the saved copy for the live one
}

function buildHelpers(data) {
  if (gridHelper) {
    scene.remove(gridHelper);
    gridHelper.geometry.dispose();
  }
  if (boxLines) {
    root.remove(boxLines);
    boxLines.geometry.dispose();
  }
  const [sx, , sz] = data.size;
  // Past 256 blocks, lines a block apart blur into a gray sheet, so draw one per chunk.
  const step = Math.max(sx, sz) > 256 ? 16 : 1;
  const n = step === 1 ? Math.ceil(Math.max(sx, sz) / 2) * 2 + 16 : Math.ceil((Math.max(sx, sz) + 48) / 32) * 32;
  gridHelper = new THREE.GridHelper(n, Math.min(n / step, 4096)); // a file can be one row of millions of blocks
  const mid = (v) => (step === 1 ? v / 2 : 16 * Math.round(v / 32));
  gridHelper.position.set(mid(sx), 0, mid(sz));
  setGridColors();
  scene.add(gridHelper);

  const boxes = currentBoxes();
  if (boxes.length) {
    const pts = [];
    const [ox, oy, oz] = data.origin;
    for (const b of boxes) {
      const x0 = Math.min(b[0], b[3]) - ox,
        y0 = Math.min(b[1], b[4]) - oy,
        z0 = Math.min(b[2], b[5]) - oz;
      const x1 = Math.max(b[0], b[3]) - ox + 1,
        y1 = Math.max(b[1], b[4]) - oy + 1,
        z1 = Math.max(b[2], b[5]) - oz + 1;
      const c = [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ];
      for (const [a, b2] of [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 4],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ])
        pts.push(...c[a], ...c[b2]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    boxLines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: new THREE.Color(cssVar('--accent')), transparent: true, opacity: 0.55 }),
    );
    root.add(boxLines);
  } else boxLines = null;
}

function setGridColors() {
  const light = scene.background && scene.background.getHSL({}).l > 0.5;
  const c = new THREE.Color(light ? 0x000000 : 0xffffff);
  gridHelper.material.vertexColors = false;
  gridHelper.material.color = c;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = light ? 0.09 : 0.06;
  gridHelper.material.needsUpdate = true;
}
function setGridY(y0) {
  if (gridHelper) {
    gridHelper.position.y = y0 - 0.001;
    needsRender = true;
  }
}

function currentBoxes() {
  const d = S.desc,
    a = S.api;
  if (!d || !a) return [];
  if (d.type === 'selection') return a.selection?.boxes || [];
  if (d.type === 'placement') return (a.placements || []).find((p) => p.id === d.id)?.boxes || [];
  const s = findShared(d.id);
  return s
    ? [
        [
          s.origin[0],
          s.origin[1],
          s.origin[2],
          s.origin[0] + s.size[0] - 1,
          s.origin[1] + s.size[1] - 1,
          s.origin[2] + s.size[2] - 1,
        ],
      ]
    : [];
}

function fit() {
  if (S.data) S.data.pendingView = null;
  frameBlocks();
}

/** Frames the blocks that are currently shown (all of them, a filter's few, or one layer). */
function frameBlocks() {
  if (!S.data) return;
  turn = null;
  const [sx, sy, sz] = S.data.size;
  const lo = [sx, sy, sz],
    hi = [-1, -1, -1];
  if (zones?.bounds && S.filter === 'all' && S.iso < 0 && S.layerMode === 'all') {
    lo.splice(0, 3, ...zones.bounds.min);
    hi.splice(0, 3, ...zones.bounds.max);
  } else if (S.vis) {
    const tf = S.data.terrainFrom ?? Infinity; // frame the build, not the land captured around it
    eachBlock(S.data.sec, (_i, b, k, ...p) => {
      if (!S.vis[k] || b >= tf) return;
      for (let a = 0; a < 3; a++) {
        if (p[a] < lo[a]) lo[a] = p[a];
        if (p[a] > hi[a]) hi[a] = p[a];
      }
    });
  }
  if (hi[0] < 0) {
    const [y0, y1] = layerRange();
    lo.splice(0, 3, 0, y0, 0);
    hi.splice(0, 3, sx - 1, y1, sz - 1);
  }
  comparison?.extendBounds(lo, hi);
  const center = new THREE.Vector3((lo[0] + hi[0] + 1) / 2, (lo[1] + hi[1] + 1) / 2, (lo[2] + hi[2] + 1) / 2);
  const radius = Math.max(2.5, Math.hypot(hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1) / 2);
  const aspect = (canvas.clientWidth - inset) / canvas.clientHeight;
  const fov = 2 * Math.atan(TAN * Math.min(1, aspect)); // portrait screens are width-bound
  const dist = (radius / Math.sin(fov / 2)) * (COMPARISON ? 1.05 : 0.95);
  const dir =
    camera === ortho
      ? camera.position.clone().sub(controls.target).normalize() // Blueprint keeps its preset or the angle it was turned to
      : new THREE.Vector3(1, 0.75, 1.25).normalize();
  if (COMPARISON) stopGlide(controls);
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(dir, dist);
  ortho.near = -dist * 20;
  persp.far = ortho.far = dist * 20;
  if (camera === ortho) {
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements; // columns 0 and 1: the screen's right and up in the world
    const half = [0, 1, 2].map((k) => (hi[k] - lo[k] + 1) / 2);
    const ext = (col) => half.reduce((s, h, k) => s + Math.abs(e[col * 4 + k]) * h, 0);
    orthoH = Math.max(ext(1), ext(0) / aspect) * 1.15;
    camera.zoom = 1;
    resize();
  }
  camera.updateProjectionMatrix();
  controls.update();
  needsRender = true;
}

/** Turns the camera to the block a portal row's link named, once this view has loaded. */
function focusBlock() {
  const f = S.focus;
  if (!f || f.key !== keyOf(S.desc) || !S.data) return;
  S.focus = null;
  const { origin, size } = S.data;
  if (!f.change && f.at.some((v, a) => v < origin[a] - 32 || v > origin[a] + size[a] + 32)) return; // the build moved since
  S.data.pendingView = null;
  const [ox, oy, oz] = origin;
  const [y0, y1] = layerRange();
  if (f.at[1] - oy < y0 || f.at[1] - oy > y1) setLayer('all'); // the layer slider hid the exit
  focusCenter(new THREE.Vector3(f.at[0] - ox + 0.5, f.at[1] - oy + 0.5, f.at[2] - oz + 0.5));
}

function focusCenter(c) {
  turn = null;
  const off = camera.position.clone().sub(controls.target); // keep the angle the view had
  if (COMPARISON) stopGlide(controls);
  const dist = Math.min(COMPARISON ? Math.max(4, off.length()) : off.length(), 14); // close enough to see a whole portal frame
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(off.normalize(), dist);
  if (camera === ortho) {
    ortho.zoom = Math.max(ortho.zoom, orthoH / (14 * TAN)); // Blueprint's distance doesn't change the size
    ortho.updateProjectionMatrix();
  }
  controls.update();
  needsRender = true;
}

let walkFor = null,
  walkCache = new Uint32Array(0);
/** The view's problem blocks in walk order, worked out once per status update. */
function walkList() {
  if (S.materialsPending) return [];
  if (zones?.focus) return zones.report?.walk ?? [];
  if (walkFor !== S.status) {
    walkFor = S.status;
    walkCache = S.status ? problems(S.status) : new Uint32Array(0);
  }
  return walkCache;
}

/** The view index of the block the walk is on, or -1. Kept as world coordinates, so a reload can't shift it. */
function walkIndex() {
  const d = S.data,
    w = S.walk;
  if (!d || !w) return -1;
  const [sx, sy, sz] = d.size;
  const [x, y, z] = w.map((v, a) => v - d.origin[a]);
  if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return -1;
  const i = (y * sz + z) * sx + x;
  const e = d.palette[blockAt(d.sec, i)];
  return e && !e.air && !e.t ? i : -1; // a reload can move the build off the block
}

/** View index `i` as [x, y, z] in the view. */
function cell(i) {
  const [sx, , sz] = S.data.size;
  return [i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz];
}

/** Next (`dir` 1) or Previous (-1) problem: the camera turns to it, the box marks it and screen readers hear it. */
function walk(dir) {
  if (!S.status) return;
  const i = stepFrom(walkList(), walkIndex(), dir);
  if (i < 0) return; // nothing left to fix; the panel says so
  const d = S.data;
  const [x, y, z] = cell(i);
  S.walk = [d.origin[0] + x, d.origin[1] + y, d.origin[2] + z];
  // A problem behind the layer slice, a later Order stage or another isolated material still gets shown.
  if (S.iso >= 0 && d.palette[blockAt(d.sec, i)].mid !== S.iso) {
    S.iso = -1;
    remesh();
  }
  if ((S.layerMode === 'below' && y > S.layerY) || (S.layerMode === 'single' && y !== S.layerY)) setLayer(null, y);
  if (S.layerMode === 'order') walkStage();
  syncWalkBox();
  S.pendingFit = false; // a filter picked just before mustn't frame the whole build over it
  S.focus = { key: keyOf(S.desc), at: S.walk };
  focusBlock();
  renderInspector();
  say(walkSay(i));
}

/** Closes the walk's card and box; Next starts again from the first problem. */
function unwalk() {
  S.walk = null;
  syncWalkBox();
  renderInspector();
  ($('walk-next') || $('inspector').querySelector('[data-filter][aria-checked="true"]'))?.focus();
}

/** Reads `text` out through the live region, even when it's the same as last time. */
function say(text) {
  $('announce').textContent = '';
  requestAnimationFrame(() => {
    $('announce').textContent = text;
  });
}

/** In Order mode, moves the stage forward until the block the walk is on shows; or once the order is worked out. */
function walkStage() {
  const d = S.data;
  d.walkStage = !d.build;
  if (!d.build) return steps(); // the order worker calls back here when it's done
  const build = steps();
  const k = build.order.indexOf(walkIndex()); // blocks the game places by itself aren't in the order: they show last
  const stage = k < 0 ? build.values.length : seek(build.starts, k + 1) - 1;
  if (stage > S.step) setStep(stage);
}

function syncWalkBox() {
  const i = walkIndex();
  const st = i < 0 ? 0 : S.status?.[i];
  const show = i >= 0 && !!st && !(built(st) && !walkList().length); // once everything's fixed there's nothing to mark
  if (show) {
    walkBox.position.set(...cell(i).map((v) => v + 0.5));
    walkBox.material.color.set(cssVar(`--${STATUS[st].key}`)); // green once fixed
  }
  walkBox.visible = show;
  needsRender = true;
}

/** After a status update: say what the block the walk is on became, such as missing once broken out, then fixed. */
function walkFollow(wasSt) {
  syncWalkBox(); // hides the box too if a reload moved the view off the block
  const i = walkIndex();
  const st = i < 0 ? 0 : S.status[i];
  if (wasSt && st && st !== wasSt)
    say(!built(st) ? STATUS[st].label : walkList().length ? t('Fixed') : t('All problems fixed'));
}

/** A block's properties as the hover card and the walk show them. */
const propsText = (e) =>
  e.p
    ? e.p
        .split(',')
        .filter((x) => !x.startsWith('waterlogged=false'))
        .join('  ')
    : '';

/** What the walk is on as one sentence, for screen readers. */
function walkSay(i) {
  const list = walkList();
  const e = S.data.palette[blockAt(S.data.sec, i)];
  return [
    t('Problem {n} of {total}', { n: seek(list, i) + 1, total: list.length }),
    STATUS[S.status[i]].label,
    t('Should be {block}', { block: nameOf(e.n) }),
    S.status[i] !== 3 && propsText(e),
    S.status[i] === 8 && contentsLines(innerAt(S.contents, i) || [], t).join(', '),
    S.walk.join(', '),
  ]
    .filter(Boolean)
    .join('. ');
}

/** The walk under the filters: where it is, what's wrong there and Previous / Next. Empty without problems. */
function walkHtml() {
  if (S.materialsPending) return `<div class="updated" role="status">${t('Checking the world…')}</div>`;
  const list = walkList(),
    i = walkIndex();
  if (!list.length && i < 0) return '';
  if (!list.length && built(S.status[i]))
    return `<div class="ready ok" id="walk-done" tabindex="-1">${ICON.check}<span>${t('All problems fixed')}</span></div>`;
  const k = i < 0 ? -1 : seek(list, i);
  const here = k >= 0 && list[k] === i;
  const pos = here
    ? t('Problem {n} of {total}', { n: k + 1, total: list.length })
    : t('{n} problems', { n: list.length });
  let card = '';
  if (i >= 0) {
    const d = S.data,
      e = d.palette[blockAt(d.sec, i)],
      st = S.status[i];
    const props = propsText(e);
    const placed = placedAt(i),
      subs = subsOf(S.desc);
    card = `<div class="walk-card">
      <div class="walk-kind">${
        built(st)
          ? `${ICON.check}${t('Fixed')}`
          : STATUS[st]
            ? `<span class="sw" style="background:${STATUS[st].color}"></span>${STATUS[st].label}`
            : ''
      }<button type="button" class="icon-btn sm walk-close" id="walk-close" aria-label="${t('Close problem')}" data-tip="${t('Close problem')}" data-key="Esc">${ICON.x}</button></div>
      <div class="walk-block"><img alt="" src="${matIcon(d.mats[e.mid])}" width="16" height="16"><span>${t('Should be {block}', { block: `<b>${esc(nameOf(e.n))}</b>` })}</span></div>
      ${props && st !== 3 ? `<div class="walk-props">${esc(props)}</div>` : ''}
      ${placed && (st === 3 || st === 7) ? `<div>${t('Placed: {block}', { block: esc(nameOf(placed)) })}</div>` : ''}
      ${contentsHtml(i, st)}
      <div class="walk-at num">${S.walk.join(', ')}</div>
      ${
        st === 3 && placed && subs?.manage && !activeSwaps().length
          ? `<button type="button" class="btn" data-substitute="${esc(placed)}" data-for="${esc(e.n)}" ${S.busy.has('subs') ? 'disabled' : ''}>${ICON.check}${t('Accept {placed} for {block} in this build', { placed: esc(nameOf(placed)), block: esc(nameOf(e.n)) })}</button>`
          : ''
      }
    </div>`;
  }
  if (!list.length) return `<div class="walk" id="walk-done" tabindex="-1">${card}</div>`;
  const shortcuts = !steppingChanges();
  return `<div class="walk" role="group" aria-label="${t('Problems')}">
    <div class="walk-nav">
      <button type="button" class="icon-btn sm" id="walk-prev" data-walk="-1" aria-label="${t('Previous problem')}" data-tip="${t('Previous problem')}" data-key="${shortcuts ? `${SHIFT}+N` : ''}">${ICON.back}</button>
      <span class="walk-pos num">${pos}</span>
      <button type="button" class="btn sm" id="walk-next" data-walk="1" ${shortcuts ? 'aria-keyshortcuts="N"' : ''}>
        ${t('Next problem')}${shortcuts ? '<kbd class="kbd" aria-hidden="true">N</kbd>' : ''}</button>
    </div>${card}</div>`;
}

/** The open build's substitutions ({schematic block: [blocks built in its place]}) and whether this player may change them. */
function subsOf(d) {
  if (d?.type === 'placement') {
    const p = S.api?.placements?.find((x) => x.id === d.id);
    return p && { subs: p.substitutes || {}, manage: !readOnly && isLive() };
  }
  const s = d?.type === 'shared' && findShared(d.id);
  // servers without substitutes leave the field out and would refuse a change
  return s ? { subs: s.substitutes || {}, manage: !!s.manage && 'substitutes' in s && !readOnly && isLive() } : null;
}

/** The block the world has at view index `i`, from the last status, where that block is wrong or a substitute. */
const placedAt = (i) => innerAt(S.placed, i);

/** The entry of `map`, keyed by index in the schematic, for view index `i`, which may lie in the surroundings. */
function innerAt(map, i) {
  const d = S.data;
  if (!map || !d) return undefined;
  if (!d.inner) return map[i];
  const [dx, dy, dz, ix, iy, iz] = d.inner;
  const [x, y, z] = cell(i).map((v, a) => v - [dx, dy, dz][a]);
  return x < 0 || y < 0 || z < 0 || x >= ix || y >= iy || z >= iz ? undefined : map[(y * iz + z) * ix + x];
}

/** What a container at view index `i` with status `st` holds wrong, or why it wasn't checked. `want`: what it should hold. */
function contentsHtml(i, st, want) {
  if (st === 8) {
    const rows = innerAt(S.contents, i);
    return `<div class="hc-sub">${
      rows
        ? contentsLines(rows, t).map(esc).join('<br>')
        : t(
            'Open it in the game to see what it holds. This server shows the difference only to players it lets read regions.',
          )
    }</div>`;
  }
  return want?.length && built(st) && CONTENTS_OFF[S.contentsOff]
    ? `<div class="hc-sub">${CONTENTS_OFF[S.contentsOff]}</div>`
    : '';
}

/** The build's substitutions, each with a remove button for whoever may change them. Nothing while there are none. */
function substitutesHtml() {
  const s = subsOf(S.desc);
  const pairs = Object.entries(s?.subs || {}).flatMap(([want, uses]) => uses.map((use) => [want, use]));
  if (!pairs.length) return '';
  let h = `<section class="panel" id="substitutes"><div class="panel-head"><h3>${t('Accepted substitutes')}</h3><span class="row-meta num">${fmt.format(S.counts?.[7] || 0)}</span></div>`;
  for (const [want, use] of pairs)
    h += `<div class="row"><span class="row-main"><span class="row-title">${esc(nameOf(use))}</span><span class="row-sub">${t('for {block}', { block: esc(nameOf(want)) })}</span></span>
      ${s.manage ? `<button type="button" class="row-action" data-unsubstitute="${esc(use)}" data-for="${esc(want)}" data-tip="${t('Stop accepting')}" aria-label="${t('Stop accepting {placed} for {block}', { placed: esc(nameOf(use)), block: esc(nameOf(want)) })}" ${S.busy.has('subs') ? 'disabled' : ''}>${ICON.x}</button>` : ''}</div>`;
  return `${h}<p class="updated" style="margin:0 0 12px">${t(S.desc.type === 'shared' ? 'Count as built for everyone who sees this share. Redstone parts are always checked exactly.' : 'Count as built in this placement. Redstone parts are always checked exactly.')}</p></section>`;
}

/** Accepts `use` where the schematic has `want` in the open build (or stops accepting it), then checks the build again. */
async function substitute(want, use, on) {
  const d = S.desc,
    cur = subsOf(d);
  if (!cur?.manage || S.busy.has('subs')) return;
  const subs = structuredClone(cur.subs);
  const uses = (subs[want] || []).filter((x) => x !== use);
  if (on) uses.push(use);
  if (uses.length) subs[want] = uses;
  else delete subs[want];
  S.busy.add('subs');
  renderInspector();
  try {
    await api('api/substitutes', {
      method: 'POST',
      body: JSON.stringify({ type: d.type, id: d.id, substitutes: subs }),
    });
    S.api = await api('api/state'); // a share's list was pushed before the reply
    onState();
    if (keyOf(S.desc) === keyOf(d)) await pollStatus(true);
  } catch (err) {
    toast(t("Couldn't change the accepted blocks"), err.message, { error: true });
  } finally {
    S.busy.delete('subs');
    renderInspector();
  }
}

// Keep pending lookups with the table that started them, including retries after a failed read.
let catalog = { blocks: new Map() };
function blockInfo(id) {
  const blockCache = catalog.blocks;
  if (!blockCache.has(id))
    blockCache.set(
      id,
      api(`api/block?n=${encodeURIComponent(id)}`).catch((err) => {
        blockCache.delete(id);
        throw err;
      }),
    );
  return blockCache.get(id);
}
function blocksToPick(table) {
  table.list ??= api('api/blocks').then(
    (r) => r.blocks,
    (err) => {
      table.list = null;
      throw err;
    },
  );
  return table.list;
}

/** Redraws the open view from its download with this window's swaps, without downloading it again; false when that failed. */
async function reswap(failed = t("Couldn't replace the block")) {
  const raw = S.raw,
    desc = S.desc;
  if (!raw || raw.key !== keyOf(desc)) return true;
  const token = Symbol(raw.key);
  S.loadingKey = token;
  S.iso = -1;
  // A big build takes seconds to count and draw again: say so over it, painted before the work starts.
  if (S.data?.nonAir > 1e6) {
    showOverlay(
      `<div class="loading"><div class="spinner"></div><div class="loading-text">${t('Replacing blocks…')}</div></div>`,
      true,
    );
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  }
  try {
    await show(desc, { ...raw.data }, token, false);
  } catch (err) {
    if (S.loadingKey !== token) return true;
    hideOverlayIfLoaded();
    toast(failed, err.message, { error: true });
    return false;
  }
  return true;
}

function canEditSwaps() {
  if (!S.desc || S.preview) return false;
  return S.desc.type !== 'shared' || currentSwapView(S, viewScope(S.desc), S.swaps.get(keyOf(S.desc)));
}

async function swapTo(from, to, loadToken) {
  const key = keyOf(S.desc);
  const table = catalog;
  S.pendingSwaps++;
  try {
    await blockInfo(to);
  } catch (err) {
    return toast(t("Couldn't replace the block"), err.message, { error: true });
  } finally {
    S.pendingSwaps--;
    if ($('settings').open) syncLangButton();
  }
  const list = S.swaps.get(key) || [];
  if (table !== catalog || loadToken !== S.data?.loadToken || !canEditSwaps() || keyOf(S.desc) !== key) return;
  if (list.length >= 64) return toast(t('A view can have at most 64 swaps'), '', { error: true });
  S.swaps.set(key, [...list, { from, to }]);
  reswap();
}
function unswap(k) {
  const key = keyOf(S.desc),
    list = (S.swaps.get(key) || []).filter((_, i) => i !== k);
  if (list.length) S.swaps.set(key, list);
  else S.swaps.delete(key);
  if (!list.length) S.swapOld = false;
  reswap();
}

const activeSwaps = () => S.preview?.list || S.swaps.get(keyOf(S.desc)) || [];

function suggestion(id) {
  if (readOnly || !isLive() || S.desc?.type !== 'shared') return;
  const s = findShared(S.desc.id);
  return s?.manage && s.suggestions?.find((item) => item.id === id);
}

async function previewSuggestion(id) {
  const item = suggestion(id);
  if (!item || S.preview || S.loadingKey || S.data?.scope !== viewScope(S.desc)) return;
  const preview = { id, name: item.name, scope: S.data.scope, list: item.swaps.map(([from, to]) => ({ from, to })) };
  S.preview = preview;
  if (!(await reswap()) && S.preview === preview) {
    S.preview = null;
    renderInspector();
  }
}

function suggestionsHtml(s) {
  if (readOnly || S.preview || !s?.manage || !s.suggestions?.length) return '';
  const disabled = S.busy.has(s.id) ? 'disabled' : '';
  return `<section class="panel request"><div class="panel-head"><h3>${t('Material suggestions')}</h3></div>
    ${s.suggestions
      .map(({ id, name, swaps }) => {
        const [[from, to]] = swaps;
        const pair = t('{from} → {to}', { from: esc(nameOf(from)), to: esc(nameOf(to)) });
        return `<div class="row"><span class="row-main"><span class="row-title">${esc(name)}</span><span class="row-sub">${pair}${swaps.length > 1 ? ` +${swaps.length - 1}` : ''}</span></span></div>
        <div class="btn-row"><button type="button" class="btn sm" data-preview-swap="${esc(id)}" ${disabled}>${ICON.eye}${t('Preview')}</button>
        <button type="button" class="btn sm" data-deny-swap="${esc(id)}" ${disabled}>${t('Deny')}</button></div>`;
      })
      .join('')}</section>`;
}

function currentFarmView() {
  const d = S.desc;
  return (
    d?.type === 'file' &&
    !S.pendingSwaps &&
    currentSwapView(S, viewScope(d), S.swaps.get(keyOf(d))) &&
    // A reload replaces the raw palette before the preview. Only the same read shares its sections.
    S.raw?.data.sec === S.data.sec
  );
}

function canSaveSwaps() {
  if (!S.desc || !S.raw || !S.data || S.busy.has('swap-save')) return false;
  if (FARM_TEST) return currentFarmView();
  if (S.desc.type !== 'file') return true;
  // saveSwapped compares palette entries by identity. They must come from the same read.
  return S.raw.data.sec === S.data.sec && (!S.loadingKey || S.loadingKey === S.data.loadToken);
}
const saveSwapsButton = (label) =>
  `<button type="button" class="btn sm" data-swap-save ${canSaveSwaps() ? '' : 'disabled'}>${ICON.download}${label}</button>`;

/** The open view's swaps, each with an undo button, and what they mean for build progress. Nothing while there are none. */
function swapsHtml() {
  if (!S.data) return '';
  const icon = (n) => {
    const m = S.data.mats.find((m) => m.n === n);
    return m ? `<img class="pick-icon" alt="" src="${matIcon(m)}">` : '';
  };
  const title = (from, to) => t('{from} → {to}', { from: esc(nameOf(from)), to: esc(nameOf(to)) });
  if (EXPORT)
    return EXPORT.swaps?.length
      ? `<section class="panel swaps" id="swaps"><div class="panel-head"><h3>${t('Replaced in this view')}</h3></div>
    <p class="updated">${t('These blocks were replaced in Litescape before this page was saved. The schematic itself still has the original blocks.')}</p>
    ${EXPORT.swaps.map(([from, to]) => `<div class="row">${icon(to)}<span class="row-main"><span class="row-title">${title(from, to)}</span></span></div>`).join('')}</section>`
      : '';
  const list = activeSwaps();
  if (!list.length) return '';
  const progress =
    S.desc.type === 'selection' || !isLive()
      ? ''
      : S.swapOld
        ? `<p class="updated warn-text">${t('This server runs an older Litescape, so build progress still compares the world with the original blocks.')}</p>`
        : `<p class="updated">${t('Build progress compares the world with the replaced blocks.')}</p>`;
  const name = S.desc.type === 'file' && S.api?.app && S.api.files?.find((f) => f.id === S.desc.id)?.name;
  // Litematica placements have an origin; BuildPrint's don't. A paired phone (litematica false) can't save.
  const pl = S.desc.type === 'placement' && S.api?.placements?.find((p) => p.id === S.desc.id);
  const placed = S.api?.litematica && pl?.origin;
  const button = (label) =>
    `<div class="btn-row">${saveSwapsButton(label)}</div>${
      pl?.sharedId && !readOnly
        ? `<div class="btn-row"><button type="button" class="btn sm" data-share-swaps="${esc(pl.id)}" ${S.busy.has(pl.id) || !validAt(pl) ? 'disabled' : ''}>${ICON.share}${t('Update copy with these blocks')}</button></div>`
        : ''
    }`;
  const shared = S.desc.type === 'shared' && findShared(S.desc.id);
  const preview = S.preview;
  let update = '';
  if (shared && isLive() && !readOnly && (shared.swapBlocks || typeof shared.suggested === 'boolean')) {
    const disabled = canUpdateSwaps(shared, list) ? '' : 'disabled';
    if (S.data.lost)
      update = `<p class="updated warn-text">${t('{block} would lose the items, text or patterns these blocks hold', { block: esc(nameOf(S.data.lost)) })}</p>`;
    if (preview) {
      update += `<div class="btn-row"><button type="button" class="btn sm primary" data-accept-swap="${esc(preview.id)}" ${disabled}>${ICON.check}${t('Accept and update copy')}</button>
        <button type="button" class="btn sm" data-deny-swap="${esc(preview.id)}" ${S.busy.has(shared.id) ? 'disabled' : ''}>${t('Deny')}</button></div>`;
    } else if (!S.data.lost) {
      if (shared.swapBlocks && shared.manage)
        update += `<div class="btn-row"><button type="button" class="btn sm" data-update-swaps ${disabled}>${ICON.share}${t('Update copy with these blocks')}</button></div>`;
      if (typeof shared.suggested === 'boolean')
        update += shared.suggested
          ? `<p class="updated">${t('You have a pending suggestion for this build')}</p>`
          : `<div class="btn-row"><button type="button" class="btn sm" data-suggest-swap ${disabled}>${ICON.share}${t('Send suggestion')}</button></div>`;
    }
  }
  const save = placed
    ? button(t('Save as a new schematic'))
    : !name
      ? ''
      : (S.data.canSaveReplacements ?? !/\.(schem|nbt)$/i.test(name))
        ? button(t('Save as a new file…'))
        : `<p class="updated">${t('Only .litematic files can be saved with replaced blocks')}</p>`;
  return `<section class="panel swaps" id="swaps"><div class="panel-head"><h3>${preview ? t('Suggested by {name}', { name: esc(preview.name) }) : t('Replaced in this view')}</h3>${preview ? `<button type="button" class="link" data-cancel-swap="${esc(preview.id)}">${t('Cancel')}</button>` : `<button type="button" class="link" data-swap-reset>${t('Reset all')}</button>`}</div>
    <p class="updated">${t('{n} blocks changed. Only this window shows it: nothing in the game, on the server or in the file has changed.', { n: fmt.format(S.data.swapped || 0) })}</p>
    ${list
      .map(
        (w, k) =>
          `<div class="row">${icon(w.to)}<span class="row-main"><span class="row-title">${title(w.from, w.to)}</span><span class="row-sub">${t('{n} blocks', { n: fmt.format(w.n || 0) })}</span></span>${preview ? '' : `<button type="button" class="row-action on" data-unswap="${k}" data-tip="${t('Undo')}" aria-label="${t('Undo replacing {from} with {to}', { from: esc(nameOf(w.from)), to: esc(nameOf(w.to)) })}">${ICON.x}</button>`}</div>`,
      )
      .join('')}${progress}${save}${update}</section>`;
}

function canUpdateSwaps(shared, list) {
  const d = S.data;
  return d?.swapped && !d.lost && d.swapList === list && d.scope === viewScope(S.desc) && !S.busy.has(shared.id);
}

async function updateSwaps(op, suggestionId, accept) {
  if (S.desc?.type !== 'shared' || readOnly || !isLive() || !S.connected) return;
  const { id } = S.desc,
    key = keyOf(S.desc),
    list = activeSwaps(),
    shared = findShared(id);
  if (!shared || S.busy.has(id)) return;
  const body = { id, updated: shared.updated };
  if (op === 'answerSwaps') {
    if (!suggestion(suggestionId)) return;
    if (accept && (S.preview?.id !== suggestionId || !canUpdateSwaps(shared, list))) return;
    Object.assign(body, { suggestion: suggestionId, accept });
  } else {
    if (S.preview || !canUpdateSwaps(shared, list)) return;
    if (op === 'suggest' ? shared.suggested !== false : !shared.swapBlocks) return;
    body.swaps = list.map(({ from, to }) => [from, to]);
  }
  S.busy.add(id);
  renderInspector();
  try {
    const result = await api(`api/${op}`, { method: 'POST', body: JSON.stringify(body) });
    if (op === 'suggest') S.submitted.set(list[0], { id: result.suggestion, list });
    if (op === 'swaps' && S.swaps.get(key) === list) {
      S.swaps.delete(key);
      if (keyOf(S.desc) === key) S.swapOld = false;
    }
    if (op === 'suggest') toast(t('Suggestion sent'));
    else if (accept === false) toast(t('Suggestion declined'));
    else toast(t('Shared copy updated'), t('Everyone who can see it gets the new version.'));
    S.api = await api('api/state').catch(() => S.api);
    onState();
  } catch (err) {
    toast(t("Couldn't share"), err.message, { error: true });
  } finally {
    S.busy.delete(id);
    renderInspector();
  }
}

/**
 * Saves the open view with this window's swaps as a new .litematic: a desktop file where the app asks, then opens it;
 * a placement in Litematica's schematics folder.
 */
async function saveSwapped() {
  if (!canSaveSwaps()) return;
  const d = S.desc,
    raw = S.raw.data,
    now = S.data.palette,
    states = [];
  raw.palette.forEach((e, i) => {
    if (e && now[i] !== e) states.push([i, now[i].n, now[i].p || '']);
  });
  S.busy.add('swap-save');
  renderInspector();
  try {
    if (d.type === 'placement') {
      const swaps = (S.swaps.get(keyOf(d)) || []).map(({ from, to }) => [from, to]);
      const name = t('{name} (replaced)', { name: S.api.placements?.find((p) => p.id === d.id)?.name || '' });
      const r = await api(
        `api/placement/save?id=${encodeURIComponent(d.id)}&name=${encodeURIComponent(name)}&swaps=${encodeURIComponent(JSON.stringify(swaps))}`,
        { method: 'POST' },
      );
      return toast(t("Saved in Litematica's schematics folder"), r.name);
    }
    const r = await api(`api/file/save?id=${encodeURIComponent(d.id)}&modified=${encodeURIComponent(raw.modified)}`, {
      method: 'POST',
      body: JSON.stringify({ states, revision: raw.revision }),
    });
    if (r.id) {
      toast(t('Saved as a new file'), t('The file you opened is unchanged.'));
      await showFile(r.id); // with a list that has it: opened from an older one, the next poll would read it all again
    }
  } catch (err) {
    toast(d.type === 'placement' ? t("Couldn't save the schematic") : t("Couldn't save the file"), err.message, {
      error: true,
    });
  } finally {
    S.busy.delete('swap-save');
    renderInspector();
  }
}

let picking = null; // the view and options for replacing a block while the palette is open
async function openSwapPicker(from, opener, current) {
  const parent = parentSearch;
  const table = catalog;
  const d = S.data,
    owner = studio;
  // A Desktop reload leaves the old rows clickable. Their load token cannot commit a replacement on the new view.
  if (S.api?.app && S.desc?.type === 'file' && S.loadingKey && S.loadingKey !== d?.loadToken)
    return toast(t('Replace…'), t('Reading the file…'), { icon: ICON.swap });
  let rows;
  S.pendingSwaps++;
  try {
    rows = await blocksToPick(table);
  } catch (err) {
    toast(t("Couldn't list the blocks"), err.message, { error: true });
    return;
  } finally {
    S.pendingSwaps--;
    if ($('settings').open) syncLangButton();
  }
  if (table !== catalog || owner !== studio || d !== S.data || !canEditSwaps() || (owner && !current())) return;
  const m = d?.mats.find((m) => m.n === from);
  if (!m) return;
  const keys = (d.palette[m.pal[0]].p || '').replace(/=[^,]*/g, '');
  const fromBe = d.palette[m.pal[0]].be;
  // Files and shared copies without placement extras may hold data the viewer cannot see.
  const held = S.desc.type === 'file' || (S.desc.type === 'shared' && !d.contents) ? !!fromBe : withData(d, from);
  openPalette('', { loadToken: d.loadToken, from, fromBe, held, keys, rows, parent, current });
  if (opener) palReturn = opener;
}

/** Blocks to replace `picking.from` with: the ones with the same properties first, then by name, or by match while typing. */
function swapItems(q) {
  const { loadToken, from, fromBe, held, keys, rows, current } = picking;
  const kind = (n) => n.slice(n.lastIndexOf('_') + 1);
  const group = [t('Similar blocks'), t('Same properties'), t('Other blocks')];
  const items = [];
  for (const [n, icon, k, be] of rows) {
    if (n === from) continue;
    const title = nameOf(n);
    const hit = q ? Math.max(...[...searchNames(n), n].map((s) => score(q, s.toLowerCase()))) : 1;
    if (!hit) continue;
    const lost = held && !keepsData(from, fromBe, n, be);
    const why = lost ? t('{block} would lose the items, text or patterns these blocks hold', { block: title }) : '';
    const src = textureUrl(icon);
    items.push({
      group: group[k !== keys ? 2 : kind(n) === kind(from) ? 0 : keys ? 1 : 2],
      icon: src ? `<img class="pick-icon" alt="" src="${src}">` : '',
      title,
      sub: why || n,
      hit,
      run: lost
        ? () => toast(t("Can't replace with {block}", { block: title }), why, { error: true })
        : studio
          ? () => current() && studio.replace(from, n)
          : () => swapTo(from, n, loadToken),
    });
  }
  const order = (x) => group.indexOf(x.group);
  items.sort((x, y) => (q ? y.hit - x.hit : 0) || order(x) - order(y) || x.title.localeCompare(y.title, lang));
  // while typing, the best matches lead whichever group they're in
  if (q) for (const it of items) it.group = t('Replace {block} with', { block: esc(nameOf(from)) });
  return items.slice(0, 200);
}

let statusTimer = 0;
// A rebuild mid-press swallows the click; polls skip it and the next one catches up.
const pressing = () => !!$('inspector').querySelector(':active');
async function pollStatus(now) {
  clearTimeout(statusTimer);
  const request = ++S.statusRequest;
  const d = S.desc;
  const data = S.data;
  if (!S.connected || !d || d.type === 'selection' || !S.data || !isLive()) return;
  // A hidden page skips it, or with finished-build notifications on asks slowly for the counts alone.
  const how = now
    ? 'full'
    : statusPoll({ hidden: document.hidden, watch: wants('done'), now: Date.now(), last: S.statusAt });
  if (how === 'wait') {
    statusTimer = setTimeout(pollStatus, 2000);
    return;
  }
  const key = keyOf(d);
  const preview = S.preview;
  let delay = 2000;
  try {
    const swaps = activeSwaps().map(({ from, to }) => [from, to]);
    const r = await api(
      `api/status?type=${d.type}&id=${encodeURIComponent(d.id)}${how === 'counts' ? '&counts=1' : ''}${swaps.length ? `&swaps=${encodeURIComponent(JSON.stringify(swaps))}` : ''}`,
    );
    if (request !== S.statusRequest || S.data !== data) return;
    if (!Array.isArray(r.counts)) throw new ConnectionError('Invalid build progress');
    S.swapOld = r.swapped === false;
    {
      const changed = r.status !== undefined && r.status !== S.statusSig; // a counts-only reply leaves the blocks as they were
      const itemsChanged = r.status !== undefined && r.shortfalls !== S.shortfalls;
      if (changed) S.statusSig = r.status;
      updateCounts(S, r);
      // New totals can invalidate the selected problem before we know which blocks changed.
      if (S.materialsPending && S.walk) {
        S.walk = null;
        data.walkStage = false;
        syncWalkBox();
      }
      if (r.status !== undefined) {
        S.placed = r.placed || null;
        S.shortfalls = r.shortfalls;
        S.contents = r.contents || null;
      }
      S.contentsOff = r.contentsOff;
      S.statusAt = Date.now();
      if (changed) {
        const was = walkIndex();
        const wasSt = was >= 0 ? S.status?.[was] : 0;
        S.status = withSurroundings(b64(r.status));
        S.statusVer = (S.statusVer || 0) + 1; // the mesher draws every chunk again
        countMaterials();
        remesh();
        walkFollow(wasSt);
      } else if (itemsChanged) countMaterials();
      const total = r.counts.slice(1).reduce((a, b) => a + b, 0);
      const pct = total ? (r.counts[1] + (r.counts[7] || 0)) / total : 0;
      const server = S.api.server?.key || '';
      tell(recordProgress(S.pct, server, key, viewName(d), pct, preview));
      if (!pressing()) renderInspector();
      renderNav();
      renderTop();
    }
  } catch (err) {
    if (request !== S.statusRequest || S.data !== data) return;
    const limited = err.message === 'rate-limited';
    if (!limited || (how === 'full' && !S.counts)) {
      // Two windows polling every 2 s can collide on every check. Retry after LitWeb's per-player cooldown.
      if (limited) delay = 750;
      S.statusErr = limited || err instanceof ConnectionError ? t('Retrying…') : checkError(err);
      renderTop();
      if (!pressing()) renderInspector();
    }
  }
  statusTimer = setTimeout(pollStatus, delay);
}

/** Why the server didn't check the world, for build progress and portals, which share a setting there. */
const checkError = (err) =>
  err.message === 'no-permission' ? t("This server doesn't let you see build progress.") : err.message;

const NEAR = 8; // blocks around the view's box a head still shows in; the server uses the same for others (LitWeb.NEAR)
/** Who stands in the view now: you, from your own game, and the players the server sends for a shared build. */
function syncHeads() {
  const d = S.data;
  const a = S.api;
  const list = [];
  if (d && !EXPORT && S.desc.type !== 'file' && isLive() && a?.me) {
    const sh = S.desc.type === 'shared' && findShared(S.desc.id);
    const local = (at) => at.map((v, k) => v - d.origin[k]);
    const me = local(a.me.at);
    if ((!sh || sh.dim === a.dim) && me.every((v, k) => v >= -NEAR && v <= d.size[k] + NEAR))
      list.push({ ...a.me, at: me, name: a.player, you: true });
    for (const p of S.here) if (p.uuid !== a.me.uuid) list.push({ ...p, at: local(p.at) });
  }
  const all = JSON.stringify(list);
  if (all !== S.headsSig) {
    S.headsSig = all; // an unchanged list doesn't redraw
    heads.set(list, performance.now(), (uuid) => `hsl(${hueOf(uuid)} 45% 55%)`);
    pickQueued = true;
    needsRender = true;
  }
  const sig = list.map((p) => `${p.uuid}:${p.name}`).join();
  if (sig !== S.hereSig && !pressing()) {
    S.hereSig = sig;
    renderInspector();
  }
}

function liveShare() {
  if (
    readOnly ||
    !S.connected ||
    !isLive() ||
    S.desc?.type !== 'shared' ||
    !S.data ||
    S.preview ||
    activeSwaps().length
  )
    return null;
  const share = findShared(S.desc.id);
  if (!share || isPending(share) || isHidden(share) || S.data.scope !== viewScope(S.desc)) return null;
  return share;
}

function claimScope() {
  const session = S.api?.claimSession;
  const share = session && liveShare();
  return share ? { session, id: share.id, updated: share.updated } : null;
}

const claims = materialClaims(
  claimScope,
  (body) => api('api/claims', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(10000) }),
  () => renderInspector(),
  (conflict) =>
    toast(
      conflict
        ? t('This claim changed. Check the collector and try again.')
        : t('Could not update this claim. Try again.'),
      '',
      { error: true },
    ),
);

function claimHtml(board, m) {
  if (!board || (m.box && !m.item)) return '';
  const collector = board.rows[m.tick];
  if (!collector && board.full) return '';
  const name = collector
    ? collector.token
      ? t('You’re collecting this')
      : t('{name} is collecting this', { name: esc(collector.name) })
    : '';
  const action =
    collector && !collector.token
      ? ''
      : `<button type="button" class="link" id="claim-${esc(m.tick)}" data-claim="${esc(m.tick)}" data-generation="${esc(board.generation)}" data-expected="${esc(collector?.token ?? '')}" aria-label="${t(collector ? 'Release {material}' : 'Claim {material}', { material: esc(m.name) })}" ${claims.busy() ? 'disabled' : ''}>${t(collector ? 'Release' : 'Claim')}</button>`;
  return `<div class="mat-claim"><span>${name}</span>${action}</div>`;
}

let playersTimer = 0;
/** About once a second: where the players who show themselves stand in the open shared build. */
async function pollPlayers() {
  clearTimeout(playersTimer);
  const d = S.desc;
  const key = keyOf(d);
  if (d?.type === 'shared' && S.data && isLive() && !document.hidden && S.api.terrain?.positions !== undefined) {
    try {
      const r = await api(`api/players?id=${encodeURIComponent(d.id)}`);
      if (keyOf(S.desc) === key) S.here = r.players;
    } catch (err) {
      if (err.message !== 'rate-limited') S.here = [];
    }
  } else S.here = [];
  syncHeads();
  playersTimer = setTimeout(pollPlayers, 1000);
}

/** Status comes per schematic block; with surroundings the view is bigger, so place it at the schematic's offset. */
function withSurroundings(st) {
  const d = S.data;
  if (!d.inner) return st;
  const [dx, dy, dz, ix, iy, iz] = d.inner;
  const [sx, , sz] = d.size;
  const out = new Uint8Array(cells(d));
  for (let y = 0, i = 0; y < iy; y++)
    for (let z = 0; z < iz; z++, i += ix) out.set(st.subarray(i, i + ix), ((y + dy) * sz + z + dz) * sx + dx);
  return out;
}

function countMaterials() {
  const d = S.data;
  if (!d) return;
  for (const m of d.mats) {
    m.cells = 0;
    m.total = 0;
    m.ok = 0;
    m.unverified = false;
  }
  const st = S.status;
  const shortfalls = st && S.shortfalls ? stateShortfalls(st, b64(S.shortfalls)) : null;
  countZone(shortfalls);
  d.act = 0;
  d.actBad = 0;
  d.notLoaded = 0;
  d.nonAir = 0;
  d.allPlaced = true;
  eachBlock(d.sec, (i, p, _slot, col, row, layer) => {
    const e = d.palette[p];
    // the Surroundings panel reports chunks it couldn't read
    if (e === null) d.notLoaded += p < (d.terrainFrom ?? Infinity);
    if (!e || e.air || e.t) return;
    d.nonAir++;
    if (!built(st?.[i])) d.allPlaced = false;
    const m = d.mats[e.mid];
    if (st && (st[i] === 5 || !STATUS[st[i]])) m.unverified = true;
    m.cells++;
    const amount = d.itemAmount(p, col, row, layer);
    m.total += amount;
    if (st) m.ok += placedItems(st[i], amount, shortfalls?.[i]);
    if (e.act) {
      d.act++;
      d.actBad += !built(st?.[i]); // missing, wrong and not-loaded all mean it isn't safe yet
    }
  });
  for (const material of d.mats) material.left = material.total - material.ok;
}

function matIcon(m) {
  if (m.icon) return m.icon;
  const d = S.data;
  const e = d.palette[m.pal[0]];
  // The first face up, or for an entity texture (a chest's sheet) the highest one, cropped to its part of the sheet.
  const sheet = (q) => /:entity\//.test(d.tex[q[0]]?.id);
  let q = null;
  for (const f of e.q || [])
    if (f[4] === 1 && (!q || (sheet(f) && f[6] > q[6]))) {
      q = f;
      if (!sheet(f)) break;
    }
  q = q || e.q?.[0];
  const t = q ? q[0] : e.f ? e.f.t : -1;
  const tint = q ? q[2] : e.f ? e.f.c : -1;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (t >= 0) {
    const r = d.atlas.rects,
      W = d.atlas.canvas.width,
      H = d.atlas.canvas.height;
    const us = q && sheet(q) ? [8, 13, 18, 23].map((j) => q[j]) : [0, 1],
      vs = q && sheet(q) ? [9, 14, 19, 24].map((j) => q[j]) : [0, 1];
    const u0 = Math.min(...us),
      v0 = Math.min(...vs),
      tw = (r[t * 4 + 2] - r[t * 4]) * W,
      th = (r[t * 4 + 3] - r[t * 4 + 1]) * H;
    const sx = r[t * 4] * W + u0 * tw,
      sy = r[t * 4 + 1] * H + v0 * th,
      sw = (Math.max(...us) - u0) * tw,
      sh = (Math.max(...vs) - v0) * th;
    g.drawImage(d.atlas.canvas, sx, sy, sw, sh, 0, 0, 16, 16);
    if (tint >= 0) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
      g.fillRect(0, 0, 16, 16);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(d.atlas.canvas, sx, sy, sw, sh, 0, 0, 16, 16);
    }
  }
  m.icon = c.toDataURL();
  return m.icon;
}

/** A paired phone or tablet (Phone.java): it can look, and the server refuses everything that changes things. */
let readOnly = false;
// A host's texture label stays out of the file. Its saved textures can still be replaced locally.
const savedLook = EXPORT?.state.look === 'embedded';
const openLook = () => S.api?.look === 'open' || savedLook;
/** Where the page's textures come from, when its host names that with <meta name="litescape-textures">: then they aren't the open look's. */
const textures = document.querySelector('meta[name="litescape-textures"]');
const namedLook = textures?.content.trim() ?? '';
const demoTextures = !!FILES && !!textures?.hasAttribute('data-demo');
// An icon the open look doesn't have, such as a modded item's, is blank instead of a broken image.
document.addEventListener(
  'error',
  (e) => {
    if (e.target.tagName === 'IMG' && openLook()) e.target.style.visibility = 'hidden';
  },
  true,
);
// Shader packs come from the game, and the mod translates them.
const noShaders = () => COMPARISON || EXPORT || readOnly || openLook();
let shownInv; // the inventory last drawn, so a poll skipped mid-click still redraws it later

async function pollState() {
  const wasConnected = S.connected;
  const previousWorld = S.liveKey;
  try {
    const a = await api('api/state');
    if (!NO_GAME && typeof a.inWorld !== 'boolean') throw new Error('Invalid world state');
    if (a.phone) {
      readOnly = true;
      // Hides managing (access, notes, surroundings, parts, Stop sharing) and Load in Litematica.
      a.litematica = false;
      for (const sh of a.shared || []) sh.manage = false;
      if (!S.loadingKey && $('overlay').querySelector('[data-unpaired]')) hideOverlayIfLoaded();
    }
    S.api = a;
    document.documentElement.classList.toggle('no-shaders', noShaders());
    document.documentElement.classList.toggle('open-look', openLook());
    if (!COMPARISON && openLook()) OWN.ready ??= restoreOwn();
    // Keep an active Studio draft on its original table until the player exits.
    if (!studio) {
      const changed = labels.changed(a.nameRevision);
      if (changed) {
        catalog = { blocks: new Map() };
        if (picking) closePalette();
        // Reset and Undo still update the swap list. Let the incoming view draw it with the new names.
        S.raw = null;
      }
      // Minecraft can export entity models after Desktop opens a file. Compare with the displayed view
      // so a poll deferred during Replace catches up without invalidating the picker or its catalog.
      const modelsChanged =
        a.app &&
        S.desc?.type === 'file' &&
        S.data?.entities?.length &&
        a.entityModelsReady !== S.data.entityModelsReady &&
        !S.loadingKey &&
        !S.pendingSwaps &&
        !picking &&
        !take &&
        !composing() &&
        !pressing();
      if ((useLook(a.look, demoTextures) || changed || modelsChanged) && S.desc) open(S.desc, { force: true });
    }
    if (JSON.stringify(a.inv) !== shownInv && S.data && !pressing()) {
      shownInv = JSON.stringify(a.inv);
      renderInspector();
    }
    for (const sh of a.shared || []) if (S.answering.get(sh.id) === sh.answer) S.answering.delete(sh.id); // the server has it now
    S.stateAt = Date.now();
    S.connected = true;
    onState();
    if (syncZones() || (zones?.draft && !pressing())) renderInspector();
    if (!wasConnected && S.data) {
      remesh();
      pollStatus();
    }
    if (!document.hidden && !pressing()) claims.poll();
    announceRequests();
    stampLooking();
    noticeShares();
  } catch {
    if (S.connected) {
      S.statusRequest++; // a late progress reply belongs to the previous connection
      if (S.data && isLive()) S.statusErr = t('Retrying…');
    }
    S.connected = false;
    claims.poll();
    if (!S.data) S.loadingKey = null; // a view that didn't load is opened again once it reconnects
    if (readOnly) showUnpaired();
    else if (!S.data) showOffline();
    renderAll();
  }
  if (wasConnected !== S.connected || previousWorld !== S.liveKey) {
    if (!$('server-menu').hidden) renderServerMenu();
    if (!$('palette').hidden && !picking) renderPalette();
  }
  if ($('settings').open && !readOnly) syncPhone(); // devices' last-seen times
  if (!NO_GAME) setTimeout(pollState, 1000); // without a game the state changes only when the visitor opens a file
}

let reloadTimer = 0;
function onState() {
  const a = S.api;
  const live = a.inWorld ? a.server?.key || '' : null;
  const started = S.liveKey === undefined;
  // Joining a server switches the page to it, unless it's the one already on screen or this is the first poll.
  if (live && S.liveKey !== undefined && live !== S.liveKey && live !== S.viewing) resetView(null);
  if (S.desc?.type === 'shared' && S.liveKey === S.viewing && !isLive()) {
    clearProgress(S);
    if (S.data && exists(S.desc)) {
      countMaterials();
      remesh();
      renderInspector();
    }
  }
  S.liveKey = live;
  // Your selection and placements left with the world; show the saved copy of the server instead.
  if (S.desc && S.desc.type !== 'shared' && S.desc.type !== 'file' && !isLive()) resetView(S.server);
  S.viewing = viewServer();
  if (S.swaps.size && isLive()) {
    for (const share of sharedList()) {
      if (!share.acceptedSwap) continue;
      const key = keyOf({ type: 'shared', id: share.id });
      const list = S.swaps.get(key);
      const remaining = remainingSwaps(list, S.submitted.get(list?.[0]), share.acceptedSwap);
      if (remaining === list) continue;
      if (remaining.length) S.swaps.set(key, remaining);
      else S.swaps.delete(key);
      if (key === keyOf(S.desc)) S.sig = null; // the acceptance may have arrived before the POST reply
    }
  }
  if (S.preview && (!S.desc || S.preview.scope !== viewScope(S.desc) || !suggestion(S.preview.id))) {
    S.preview = null;
    if (S.data && S.desc && exists(S.desc) && S.data.scope === viewScope(S.desc)) reswap();
  }
  syncHeads(); // your own head moves with each state, not on the players timer
  if (S.access) {
    const sh = findShared(S.access.id);
    if (!sh || (sh.access === S.access.access && JSON.stringify(sh.players) === JSON.stringify(S.access.players)))
      S.access = null; // the server has it now
  }
  renderConn();
  renderNav();
  renderFoot();
  if (studio) {
    studio.poll();
    return;
  }
  if (a.app && !a.files.length) {
    S.desc = null;
    S.data = null;
    S.loadingKey = null;
    clearScene();
    renderAll();
    showOverlay(emptyHtml('files'));
    return;
  }
  if (!a.app && !a.inWorld && !a.servers?.length) {
    S.desc = null;
    S.data = null;
    S.loadingKey = null;
    clearScene();
    renderAll();
    showOverlay(emptyHtml('world'));
    return;
  }
  if (!S.desc) {
    const fromHash = parseHash();
    if (started && isLive() && fromHash?.id && !exists(fromHash))
      toast(
        t('This view is gone'),
        t('The placement was removed or is no longer shared. Pick another one from the sidebar.'),
        { icon: ICON.alert },
      );
    const first =
      fromHash && exists(fromHash)
        ? fromHash
        : a.app
          ? { type: 'file', id: a.files[0].id }
          : isLive() && a.selection
            ? { type: 'selection' }
            : isLive() && a.placements?.[0]
              ? { type: 'placement', id: a.placements[0].id }
              : sharedList().find((s) => !isHidden(s) && !isPending(s))
                ? { type: 'shared', id: sharedList().find((s) => !isHidden(s) && !isPending(s)).id }
                : null;
    if (first) open(first, { replace: true });
    else {
      showOverlay(emptyHtml(isLive() ? 'selection' : a.inWorld ? 'nothing-shared' : 'world'));
      renderAll();
    }
    return;
  }
  if (!exists(S.desc)) {
    if (S.desc.type === 'selection') showOverlay(emptyHtml('selection'));
    else showOverlay(emptyHtml('gone'));
    S.data = null;
    S.loadingKey = null;
    clearScene();
    renderAll();
    return;
  }
  if (!S.data && !S.loadingKey) {
    open(S.desc, { force: true });
    return;
  }
  const sig = viewScope(S.desc);
  if (sig !== S.sig) {
    if (S.changes) clearChanges();
    // The selection or placement changed in game (or a failed load may now work): reload once it settles.
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => open(S.desc, { force: true }), 450);
    S.sig = sig;
  }
  renderTop();
}

function exists(d) {
  const a = S.api;
  if (d.type === 'file') return !!a.files?.some((f) => f.id === d.id);
  if (d.type === 'shared') return !!findShared(d.id);
  if (!isLive()) return false; // your selection and placements belong to the world you're in
  if (d.type === 'selection') return !!a.selection;
  if (d.type === 'placement') return !!(a.placements || []).find((p) => p.id === d.id);
  return false;
}

function parseHash(hash = location.hash) {
  const [, type, id, pos, viewpoint] = hash.split('/');
  const at = pos?.split(',').map(Number);
  if (!['selection', 'placement', 'shared', 'file'].includes(type)) return null;
  let raw;
  try {
    raw = id && decodeURIComponent(id);
  } catch {
    return null; // a hand-edited hash with a broken escape
  }
  if (pos === 'view1') return type === 'shared' && publicShare(raw) ? { type, id: raw, viewpoint } : null;
  return { type, id: raw || undefined, ...(at?.length === 3 && at.every(Number.isFinite) && { at }) };
}

function clearScene({ keepPinDraft = false } = {}) {
  comparison?.dispose();
  comparison = null;
  syncZones();
  for (const c of [...chunkMeshes.keys()]) dropChunk(c);
  clearFarmMarks();
  canvas.style.cursor = '';
  S.pickMode = null;
  renderMeasure();
  hideHover();
  walkBox.visible = false;
  clearChanges();
  resetPins(keepPinDraft);
  S.here = [];
  S.headsSig = '';
  S.hereSig = '';
  heads.set([], 0);
  needsRender = true;
}

function resetPins(keepDraft = false) {
  S.pinPick = false;
  if (!keepDraft) {
    S.pinDraft = null;
    S.pinRetry = null;
  }
  S.pinOpen = -1;
  pinLayer.replaceChildren();
  pinMarks = [];
  pinSig = '';
}

let lastOverlay = null;
function showOverlay(html, translucent = false) {
  views.update(false);
  const o = $('overlay');
  if (html === lastOverlay && !o.hidden) return; // shown again every second; its buttons keep the focus and clicks
  o.innerHTML = lastOverlay = html;
  o.hidden = false;
  o.classList.toggle('translucent', translucent);
  $('layers').hidden = $('nav-cube').hidden = true;
  turn = null;
  for (const b of o.querySelectorAll('[data-go]'))
    b.addEventListener('click', () => open(JSON.parse(b.dataset.go), { force: true, retry: true }));
  for (const b of o.querySelectorAll('[data-palette]')) b.addEventListener('click', () => openPalette(''));
  for (const b of o.querySelectorAll('[data-open-file]')) b.addEventListener('click', openFile);
}
function hideOverlayIfLoaded() {
  if (!S.data) return;
  S.loadingKey = null;
  $('overlay').hidden = true;
  $('layers').hidden = $('nav-cube').hidden = false;
  renderLayers();
  if (S.pinRetry?.token && S.pinRetry.token === S.data.loadToken) resumePinEdit();
}
function setLoadingText(t) {
  lastOverlay = null;
  const el = $('overlay').querySelector('.loading-text');
  if (el) el.textContent = t;
}
function loadingHtml(desc) {
  const what =
    desc.type === 'selection' && S.api?.serverMod && S.api?.regionRead !== 'no'
      ? t('Reading blocks from the server…')
      : desc.type === 'shared'
        ? t('Downloading the shared schematic…')
        : desc.type === 'placement'
          ? t('Reading your placement…')
          : desc.type === 'file'
            ? t('Reading the file…')
            : t('Reading loaded chunks…');
  return `<div class="loading"><div class="spinner"></div><div class="loading-text">${what}</div></div>`;
}
function showOffline() {
  if (COMPARISON) return COMPARISON.retry(showOverlay, pollState, t);
  if (S.demo) return showOverlay(`<div class="empty"><h2>${t('Offline')}</h2><p>${t('Retrying…')}</p></div>`);
  showOverlay(`<div class="empty">
    <div class="empty-icon">${ICON.plug}</div>
    <h2>${t("Can't reach Minecraft")}</h2>
    <p>${t('This page is served by the Litescape mod. Start Minecraft with the mod installed and this page reconnects on its own.')}</p>
    <div class="progress-line"><i></i></div></div>`);
}
/** On a phone: access was turned off, Minecraft restarted (new pairing code) or the Wi-Fi dropped. */
function showUnpaired() {
  showOverlay(`<div class="empty" data-unpaired>
    <div class="empty-icon">${ICON.plug}</div>
    <h2>${t('Not connected to your computer')}</h2>
    <p>${t('Phone access may be off, or Minecraft restarted. On your computer, open Settings in Litescape, then Phone or tablet, and scan the code again.')}</p></div>`);
}
/** `again: false` when trying again gives the same answer; `app` when the desktop app has room for what this page hasn't. */
function showError(desc, msg, { again = true, app = false } = {}) {
  if (msg === 'not-saved') {
    // Retrying can't help: the copy only exists once it's been opened on its server.
    showOverlay(`<div class="empty">
    <div class="empty-icon">${ICON.download}</div>
    <h2>${t('Not downloaded yet')}</h2>
    <p>${t("You haven't opened this one on {server}, so there's no saved copy. Join the server in Minecraft and open it once to keep it here.", { server: esc(serverInfo()?.name || t('its server')) })}</p></div>`);
    return;
  }
  const nice =
    {
      'no-permission': t(
        'The server only lets operators read areas. Ask an operator, or change region-read in config/litweb-server.properties.',
      ),
    }[msg] || msg;
  showOverlay(`<div class="empty">
    <div class="empty-icon" style="color:var(--danger)">${ICON.alert}</div>
    <h2>${t("Couldn't load this view")}</h2>
    <p>${esc(nice)}</p>${app ? `<p>${t('The Litescape app for computers has room for bigger builds.')}</p>` : ''}
    <div class="btn-row">${app ? `<a class="btn primary" href="${SITE}" target="_blank" rel="noopener">${t('Get the desktop app')}</a>` : ''}${again ? `<button class="btn" data-go='${esc(JSON.stringify(desc))}'>${ICON.retry}${t('Try again')}</button>` : ''}${FILES && !FILES.single ? `<button class="btn" data-open-file>${t('Open file…')}</button>` : ''}</div></div>`);
}
function emptyHtml(kind) {
  if (kind === 'files' && FILES)
    return `<div class="empty">
    <div class="empty-icon">${ICON.placement}</div>
    <h2>${t('Open a schematic')}</h2>
    <p>${t('Pick a .litematic, .schem or .nbt file, or drop one here. Files open on this device and are never uploaded.')}</p>
    <div class="btn-row"><button class="btn primary" data-open-file>${t('Open file…')}</button></div>
    <p class="updated">${t('Builds of up to 1,024×1,024×1,024 blocks with the air open here, as far as this device has room for their blocks.')}</p></div>`;
  if (kind === 'files')
    return `<div class="empty">
    <div class="empty-icon">${ICON.placement}</div>
    <h2>${t('No schematic files yet')}</h2>
    <p>${t("Schematics in Litematica's folder in each of your Minecraft instances show up here, and so does any schematic file you open or drop on this window.")}</p>
    <div class="btn-row"><button class="btn primary" data-open-file>${t('Open file…')}</button></div></div>`;
  if (kind === 'world')
    return `<div class="empty">
    <div class="empty-icon">${ICON.globe}</div>
    <h2>${t('Join a world')}</h2>
    <p>${t("Open a singleplayer world or join a server. Your selection and placements show up here as soon as you're in.")}</p></div>`;
  if (kind === 'nothing-shared')
    return `<div class="empty">
    <div class="empty-icon">${ICON.shared}</div>
    <h2>${t('Nothing shared on {server}', { server: esc(serverInfo()?.name || t('this server')) })}</h2>
    <p>${t('Nobody had shared a schematic with you when you last visited. Pick another server from the switcher.')}</p></div>`;
  if (kind === 'gone')
    return `<div class="empty">
    <div class="empty-icon">${ICON.placement}</div>
    <h2>${t('This view is gone')}</h2>
    <p>${S.api?.app ? t('The file was moved or deleted. Pick another one from the sidebar.') : t('The placement was removed or is no longer shared. Pick another one from the sidebar.')}</p>
    <div class="btn-row"><button class="btn" data-palette>${t('Browse views')} <kbd class="kbd">${MOD} K</kbd></button></div></div>`;
  return `<div class="empty">
    <div class="empty-icon">${ICON.selection}</div>
    <h2>${t('Select an area in Minecraft')}</h2>
    <ol>
      <li><span>${t('Hold Litematica\'s tool item (a stick by default) and switch to <b>Area Selection</b> mode with <span class="kbd">Ctrl</span> + scroll. With BuildPrint, use its area selection instead.')}</span></li>
      <li><span>${t('Left-click one corner, right-click the opposite corner.')}</span></li>
      <li><span>${t('The area appears here in 3D and updates while you adjust it.')}</span></li>
    </ol></div>`;
}

function renderAll() {
  renderConn();
  renderNav();
  renderTop();
  renderInspector();
  renderFoot();
  renderLayers();
}

function renderConn() {
  const el = $('conn');
  el.classList.toggle('ok', S.connected === true);
  el.classList.toggle('bad', S.connected === false);
  const status =
    S.connected === false ? t('Offline') : S.connected ? t(S.demo ? 'Simulated' : 'Live') : t('Connecting…');
  el.querySelector('.conn-text').textContent = status;
  if (S.demo) {
    el.title = status;
    return;
  }
  el.title = S.api?.app
    ? ''
    : S.connected
      ? t('Connected to Minecraft')
      : S.connected === false
        ? t('Minecraft is not reachable. Retrying.')
        : '';
}

function rowHtml({
  desc,
  icon,
  title,
  sub,
  meta = '',
  action = '',
  pct,
  group,
  current = keyOf(desc) === keyOf(S.desc),
}) {
  const bar = pct == null ? '' : `<span class="mini-bar"><i style="width:${(pct * 100).toFixed(1)}%"></i></span>`;
  const key = group ? ` data-group="${esc(group)}"` : '';
  return `<div class="row" role="button" tabindex="0"${key} data-desc='${esc(JSON.stringify(desc))}' aria-current="${current}">
    <span class="row-icon">${icon}</span>
    <span class="row-main"><span class="row-title">${esc(title)}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}${bar}</span>
    ${meta ? `<span class="row-meta">${meta}</span>` : ''}${action}</div>`;
}

let lastNav = null;
function renderNav() {
  const a = S.api;
  const nav = $('nav');
  renderServer();
  renderTitle();
  if (!a?.app && !a?.inWorld && !a?.servers?.length) {
    nav.innerHTML = '';
    lastNav = null;
    return;
  }
  const pending = requestRows(requests(), !!S.expanded.get('requests'), S.desc);
  $('toggle-sidebar').classList.toggle('dot', pending.total > 0); // shows while the sidebar is closed
  const h = EXPORT
    ? `<div class="nav-section">${rowHtml({ desc: { type: 'file', id: 'export' }, icon: ICON.placement, title: EXPORT.view.name, sub: S.data ? dims(S.data.size) : '' })}</div>`
    : FILES?.single
      ? ''
      : a.app
        ? filesNavHtml(a)
        : isLive()
          ? requestsNavHtml(pending) + liveNavHtml(a) + sharedNavHtml(pending.current)
          : savedNoteHtml() + sharedNavHtml();
  if (h !== lastNav) {
    redraw(nav, h);
    lastNav = h;
  }
}

/** The Litescape app's schematic files, newest first, with a filter once there are enough to need one. */
function filesNavHtml(a) {
  let h = `<div class="nav-section"><div class="nav-head">${t('Schematic files')}<button class="link" id="open-file">${t('Open file…')}</button></div>`;
  // Instances can hold hundreds of schematics in three formats; a short list doesn't need the box.
  const long = a.files.length > 10;
  if (long)
    h += `<div class="mat-tools"><input class="mat-filter" id="file-filter" placeholder="${t('Filter {n} files', { n: a.files.length })}" aria-label="${t('Filter {n} files', { n: a.files.length })}" value="${esc(S.fileQuery)}" autocomplete="off" spellcheck="false"></div>`;
  const q = long ? S.fileQuery.trim().toLowerCase() : '';
  const files = q ? a.files.filter((f) => f.name.toLowerCase().includes(q)) : a.files;
  for (const f of files)
    h += rowHtml({
      desc: { type: 'file', id: f.id },
      icon: ICON.placement,
      title: f.name,
      meta: FILES && f.code ? esc(f.code) : '',
      sub: new Date(f.modified).toLocaleDateString(lang, { dateStyle: 'medium' }),
    });
  if (q && !files.length) h += `<div class="mats-more">${t('No matching files')}</div>`;
  return `${h}</div>`;
}

async function showFile(id) {
  S.api = await api('api/state');
  renderNav();
  if (id) open({ type: 'file', id });
}

async function openFile() {
  try {
    const { id } = await api('api/app/open', { method: 'POST' });
    if (id) await showFile(id);
  } catch (err) {
    toast(t("Couldn't open the file"), err.message, { error: true });
  }
}

function savedNoteHtml() {
  const info = serverInfo();
  return `<div class="saved-note" role="note">${ICON.server}<p>${t('<b>Saved copy</b> from {when}. Join {server} in Minecraft for your placements and live progress.', { when: info?.seen ? ago(info.seen) : t('your last visit'), server: esc(info?.name || t('this server')) })}</p></div>`;
}

function sharedNavHtml(currentRequest = false) {
  const a = S.api;
  const live = isLive();
  const nHidden = sharedList().filter(isHidden).length;
  const toggle = nHidden
    ? `<button type="button" class="link" data-show-hidden aria-pressed="${S.showHidden}">${S.showHidden ? ICON.eye : ICON.eyeOff}${t('{n} hidden', { n: nHidden })}</button>`
    : '';
  let h = `<div class="nav-section"><div class="nav-head">${live ? t('Shared on this server') : t('Shared on {server}', { server: esc(serverInfo()?.name || t('this server')) })}${toggle}</div>`;
  if (live && !a.serverMod)
    h += `<div class="nav-empty">${t('Install Litescape on the server to see what other players are building.')}</div>`;
  else if (!sharedList().length)
    h += `<div class="nav-empty">${
      live
        ? t('Nothing shared yet. Share one of your placements so others can follow it.')
        : t('Nothing was shared with you here on your last visit.')
    }</div>`;
  for (const g of groupShares(sharedList().filter((s) => S.showHidden || !isHidden(s)))) {
    if (live && g.every(isPending)) continue; // listed under Share requests
    h += g.length > 1 ? groupRowHtml(g, currentRequest) : shareRowHtml(g[0]);
  }
  return `${h}</div>`;
}

const dimNote = (s) => (isLive() && s.dim !== S.api.dim ? ` · ${esc(dimName(s.dim))}` : '');
function shareAction(s) {
  const hid = isHidden(s);
  return s.mine || (s.answer && (!isLive() || readOnly))
    ? ''
    : `<button class="row-action" ${s.answer ? `data-answer="${esc(s.id)}" data-accept="${hid}"` : `data-hide="${esc(s.id)}"`} data-tip="${hid ? t('Show it in your list again') : t('Hide it from your list')}">${hid ? `${ICON.eye}${t('Unhide')}` : `${ICON.eyeOff}${t('Hide')}`}</button>`;
}
function suggestionBadge(shares) {
  const n = suggestionCount(shares);
  if (!n) return '';
  const label = esc(t('Material suggestions'));
  return `<span class="chip accent" role="img" aria-label="${label} ${n}" data-tip="${label}">${ICON.swap}${n}</span>`;
}

const shareRowHtml = (s) =>
  rowHtml({
    group: groupKey(s),
    desc: { type: 'shared', id: s.id },
    icon: ICON.shared,
    title: s.name,
    sub: `${s.mine ? t('You') : esc(s.ownerName)} · ${dims(s.size)}${dimNote(s)}`,
    meta: accessBadge(s) + suggestionBadge([s]),
    action: shareAction(s),
    pct: isLive() ? S.pct.get(`shared:${s.id}`) : null,
  });

/** One row for the same build shared at one spot by several players. It opens to a row per share, each with its own actions. */
function groupRowHtml(g, currentRequest) {
  const p = primary(g, answerOf);
  const key = groupKey(p);
  const members = byOwner(g);
  const names = members.map((s) => (s.mine ? t('You') : s.ownerName));
  const asking = (s) => isLive() && isPending(s);
  const pending = g.filter(asking).length;
  const asks = t('{n} share requests', { n: pending });
  const label = t('{n} shares at this spot', { n: g.length });
  const picked = g.find((s) => S.desc?.type === 'shared' && S.desc.id === s.id);
  const open = S.expanded.get(key) ?? (!!picked && picked !== p);
  let h = rowHtml({
    desc: { type: 'shared', id: p.id },
    icon: ICON.shared,
    title: p.name,
    sub: `<span aria-hidden="true">${esc(ownerLabel(names))}</span><span class="sr-only">${esc(new Intl.ListFormat(lang).format(names))}</span> · ${dims(p.size)}${dimNote(p)}`,
    meta: `${accessBadge(p)}${open ? '' : suggestionBadge(g)}${pending ? `<span class="count" role="img" aria-label="${esc(asks)}" data-tip="${esc(asks)}">${pending}</span>` : ''}`,
    action: `<button type="button" class="row-action group-toggle" data-expand="${esc(key)}" aria-expanded="${!!open}" aria-label="${esc(label)}" data-tip="${esc(label)}">${ICON.chevron}${g.length}</button>`,
    pct: isLive() ? S.pct.get(`shared:${p.id}`) : null,
    current: !currentRequest && !open && !!picked,
  });
  if (!open) return h;
  h += `<div class="group-members" role="group" aria-label="${esc(label)}">`;
  for (const s of members)
    h += rowHtml({
      desc: { type: 'shared', id: s.id },
      current: !currentRequest && picked === s,
      icon: ICON.user,
      title: s.mine ? t('You') : s.ownerName,
      sub: esc(s.name),
      meta: (asking(s) ? `<span class="chip ask">${t('Share request')}</span>` : accessBadge(s)) + suggestionBadge([s]),
      action: shareAction(s),
    });
  return `${h}</div>`;
}

function requestsNavHtml({ visible, total, first, open }) {
  if (!total) return '';
  const h = `<div class="nav-section"><div class="nav-head">${t('Share requests')}<span class="count">${total}</span></div>`;
  const cards = visible.map(
    (s) =>
      `<div class="request">${rowHtml({
        group: groupKey(s),
        desc: { type: 'shared', id: s.id },
        icon: ICON.shared,
        title: s.name,
        sub: `${esc(s.ownerName)} · ${dims(s.size)}`,
        meta: accessBadge(s) + suggestionBadge([s]),
      })}${answerButtons(s.id, 'sm')}</div>`,
  );
  if (total > first) {
    cards.splice(
      first,
      0,
      `<button type="button" class="row-action group-toggle" data-expand="requests" aria-expanded="${open}">${ICON.chevron}${t('{n} more', { n: total - first })}</button>`,
    );
  }
  return `${h}${cards.join('')}</div>`;
}
const answerButtons = (id, size = '') =>
  readOnly
    ? ''
    : `<div class="btn-row"><button class="btn ${size} primary" data-answer="${esc(id)}" data-accept="true">${ICON.check}${t('Accept')}</button><button class="btn ${size}" data-answer="${esc(id)}" data-accept="false">${ICON.x}${t('Deny')}</button></div>`;

/** Says so when a share request arrives, so it doesn't wait unseen in the sidebar. */
function announceRequests() {
  if (!isLive()) return;
  const fresh = sharedList().filter((s) => isPending(s) && !S.announced.has(s.id));
  for (const s of fresh) S.announced.add(s.id);
  if (fresh.length === 1)
    toast(t('{name} wants to share a schematic with you', { name: fresh[0].ownerName }), fresh[0].name, {
      icon: ICON.shared,
      action: t('Review'),
      run: () => open({ type: 'shared', id: fresh[0].id }),
    });
  else if (fresh.length) {
    let names = fresh
      .slice(0, 2)
      .map((s) => clip(s.name, 32))
      .join(', ');
    if (fresh.length > 2) names += ` · ${t('{n} more', { n: fresh.length - 2 })}`;
    toast(t('New share requests'), names, {
      icon: ICON.shared,
      action: t('Review'),
      run: () => open({ type: 'shared', id: fresh[0].id }),
    });
  }
}

const NOTIFY = 'Notification' in window;
let notifyOn = {}; // kind -> on; a kind not set yet is on in the desktop app and off in a browser
try {
  notifyOn = JSON.parse(localStorage.getItem('litweb.notify')) || {};
} catch {}
const switchedOn = (kind) => notifyOn[kind] ?? !!window.litescape;
const wants = (kind) => NOTIFY && Notification.permission === 'granted' && switchedOn(kind);
let toldHere = {}; // "already told" when this browser won't store it
const shown = new Set(); // open notifications, kept so their click handlers stay alive
const PAGE = Math.random().toString(36).slice(2); // this page among the viewer pages open in this browser or app
const looking = () => !document.hidden && document.hasFocus();

/** While the player looks at this page, other viewer pages leave notifying to it, since it shows the toast. */
function stampLooking() {
  try {
    if (looking()) localStorage.setItem('litweb.looking', JSON.stringify({ page: PAGE, at: Date.now() }));
    else if (JSON.parse(localStorage.getItem('litweb.looking'))?.page === PAGE)
      localStorage.removeItem('litweb.looking');
  } catch {}
}
function lookedAtElsewhere() {
  try {
    const l = JSON.parse(localStorage.getItem('litweb.looking'));
    return !!l && l.page !== PAGE && Date.now() - l.at < 3000; // a page that closed without saying so expires
  } catch {
    return false;
  }
}
for (const ev of ['focus', 'blur']) addEventListener(ev, stampLooking);
document.addEventListener('visibilitychange', stampLooking);

/** Share requests and updates in the live server's list. The page's first look at a server only records them. */
function noticeShares() {
  const a = S.api;
  const server = a.inWorld && a.server?.key;
  if (!server || !a.listed) return; // until the server's list arrives, the state holds an empty placeholder
  const quiet = !S.seenServers.has(server);
  S.seenServers.add(server);
  tell(shareEvents(server, a.shared, isPending), quiet);
}

/**
 * Records events as told for every viewer page of this browser or app, so a reload or a second window doesn't tell
 * them again (the lock keeps two pages from both claiming one), then notifies about the new ones if nobody's looking.
 */
async function tell(events, quiet = false) {
  if (!events.length) return;
  const record = () => {
    const told = { ...toldHere }; // what this page told stays told even if storage fails to save it
    try {
      const saved = JSON.parse(localStorage.getItem('litweb.told'));
      if (saved && typeof saved === 'object') Object.assign(told, saved);
    } catch {}
    const before = JSON.stringify(told);
    const fresh = claim(told, events, Date.now(), quiet);
    toldHere = told;
    if (JSON.stringify(told) !== before)
      try {
        localStorage.setItem('litweb.told', JSON.stringify(told));
      } catch {}
    return fresh;
  };
  const fresh = (navigator.locks ? await navigator.locks.request('litweb.told', record) : record()).filter((e) =>
    wants(e.kind),
  );
  if (!fresh.length || looking() || lookedAtElsewhere()) return; // looking: the page itself shows it
  for (const m of messages(fresh, t))
    try {
      const n = new Notification(m.title, { body: m.body, tag: m.tag, lang });
      shown.add(n);
      n.onclose = () => shown.delete(n);
      n.onclick = () => {
        n.close();
        window.focus();
        window.litescape?.focus?.(); // the app raises its window; a page can't bring it in front of Minecraft
        const [type, ...id] = m.open.split(':');
        if (m.server !== viewServer()) resetView(m.server); // the server it came from, live or by now a saved copy
        open({ type, id: id.join(':') || undefined });
      };
    } catch {} // Chrome on Android only shows them from a service worker
}

/** Who can see a shared schematic, counting a change that's still on its way to the server. */
function accessOf(sh) {
  return S.access?.id === sh.id ? S.access : { access: sh.access || 'everyone', players: sh.players || {} };
}
function accessText(sh) {
  const { access, players } = accessOf(sh);
  const n = Object.keys(players).length;
  if (access === 'everyone') return t('Everyone on the server');
  if (access === 'private' || !n) return sh.mine ? t('Only you') : t('Only {name}', { name: sh.ownerName }); // nobody picked yet
  if (sh.mine) return t('You and {n} players', { n });
  const me = Object.values(players).includes(S.api?.player) ? 1 : 0; // names: the page doesn't know your UUID
  const others = n - me;
  const owner = sh.ownerName;
  if (!others) return me ? t('{owner} and you', { owner }) : owner;
  return t(me ? '{owner}, you and {n} others' : '{owner} and {n} others', { owner, n: others });
}
function accessBadge(sh) {
  const { access } = accessOf(sh);
  if (access === 'everyone') return '';
  const tip = accessText(sh);
  return `<span class="row-badge" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}">${access === 'private' ? ICON.lock : ICON.people}</span>`;
}

function liveNavHtml(a) {
  let h = `<div class="nav-section"><div class="nav-head">${t('Selection')}</div>`;
  h += a.selection
    ? rowHtml({
        desc: { type: 'selection' },
        icon: ICON.selection,
        title: a.selection.name,
        sub: `${dims(boxSize(a.selection.boxes))}${a.selection.boxes.length > 1 ? ` · ${t('{n} boxes', { n: a.selection.boxes.length })}` : ''}`,
      })
    : `<div class="nav-empty">${t("Nothing selected. Use Litematica's or BuildPrint's area selection in game.")}</div>`;
  h += `</div><div class="nav-section"><div class="nav-head">${t('Your placements')}</div>`;
  if (!a.placements?.length)
    h += `<div class="nav-empty">${t('No schematics placed. Load one in Litematica or BuildPrint to track its build here.')}</div>`;
  for (const p of a.placements || []) {
    const shared = !!p.sharedId;
    const sh = shared && a.serverMod && !readOnly && findShared(p.sharedId);
    const label =
      sh?.mine && sh.manage ? `<span class="audience">${t('Shared')} · ${esc(accessText(sh))}</span>` : t('Shared');
    const busy = S.busy.has(p.id);
    const tip = !a.serverMod
      ? t('The server needs Litescape to share')
      : shared
        ? t('Shared. Open it to choose who can see it')
        : t('Share to the server. Only you see it until you choose who else can');
    const action = readOnly
      ? ''
      : `<button class="row-action ${shared ? 'on' : ''}" data-share="${esc(p.id)}" aria-disabled="${!a.serverMod || busy}" data-tip="${esc(tip)}">${shared ? ICON.check + label : ICON.share + t(busy ? 'Sharing…' : 'Share')}</button>`;
    h += rowHtml({
      desc: { type: 'placement', id: p.id },
      icon: ICON.placement,
      title: p.name,
      sub: dims(boxSize(p.boxes)) + (p.enabled ? '' : ` · ${t('hidden in game')}`),
      action,
      pct: S.pct.get(`placement:${p.id}`),
    });
  }
  return `${h}</div>`;
}

/** The connected server first, then the rest by last visit. */
function serverList() {
  const a = S.api;
  const list = [...(a?.servers || [])];
  if (a?.inWorld && a.server) {
    const i = list.findIndex((s) => s.key === a.server.key);
    list.unshift({ ...(i >= 0 ? list.splice(i, 1)[0] : { shared: [] }), ...a.server, live: true });
  }
  return list;
}

let lastServer = null;
function renderServer() {
  const info = serverInfo();
  const el = $('server-pick');
  const h = info
    ? `<button type="button" class="server-btn" id="server-btn" aria-haspopup="listbox" aria-expanded="${!$('server-menu').hidden}" aria-controls="server-menu">${monogram(info.name, info.key)}<span class="row-main"><span class="row-title">${esc(info.name)}</span><span class="row-sub">${
        isLive()
          ? `${S.connected ? '<span class="live-dot"></span>' : ''}${esc(serverStatus(S, t, lang, info.address))}`
          : `${t('Saved copy')} · ${info.seen ? ago(info.seen) : ''}`
      }</span></span>${ICON.updown}</button>`
    : '';
  el.hidden = !info;
  if (h !== lastServer) {
    const focused = document.activeElement?.id === 'server-btn';
    el.innerHTML = lastServer = h;
    if (focused) $('server-btn')?.focus();
  }
}

let srvSel = 0,
  srvItems = [];
function openServerMenu() {
  $('server-menu').hidden = false;
  $('server-search').value = '';
  srvSel = Math.max(
    0,
    serverList().findIndex((s) => s.key === viewServer()),
  );
  placeServerMenu();
  renderServerMenu();
  $('server-search').focus();
  renderServer();
}
function placeServerMenu() {
  const btn = $('server-btn');
  $('server-menu').style.top = `${btn.offsetTop + btn.offsetHeight + 4}px`;
}
// Zooming resizes the page, and in the macOS desktop app it also changes the height of the row above the button.
addEventListener('resize', () => $('server-menu').hidden || placeServerMenu());
function closeServerMenu(refocus = true) {
  if ($('server-menu').hidden) return;
  $('server-menu').hidden = true;
  renderServer();
  if (refocus) $('server-btn')?.focus();
}
function renderServerMenu() {
  const q = $('server-search').value.trim().toLowerCase();
  srvItems = serverList().filter((s) => !q || `${s.name} ${s.address}`.toLowerCase().includes(q));
  srvSel = Math.min(srvSel, Math.max(0, srvItems.length - 1));
  $('server-list').innerHTML =
    srvItems
      .map((s, i) => {
        const sub = esc(s.live ? serverStatus(S, t, lang, s.address) : s.address || '');
        const meta = s.live ? '' : `<span class="row-meta">${ago(s.seen)}</span>`;
        return `<button type="button" class="pal-item" role="option" id="srv-${i}" data-srv="${i}" aria-selected="${i === srvSel}">${monogram(s.name, s.key)}<span class="row-main"><span class="row-title">${esc(s.name)}</span><span class="row-sub">${sub}</span></span>${s.key === viewServer() ? `<span class="srv-check" aria-label="${t('Showing')}">${ICON.check}</span>` : meta}</button>`;
      })
      .join('') || `<div class="pal-empty">${t('No matching servers')}</div>`;
  $('server-search').setAttribute('aria-activedescendant', srvItems.length ? `srv-${srvSel}` : '');
  document.getElementById(`srv-${srvSel}`)?.scrollIntoView({ block: 'nearest' });
}

/** Clears the open view so the next state poll opens the first thing on the picked server. */
function resetView(key) {
  S.preview = null;
  S.server = key && key !== S.api?.server?.key ? key : null; // picking the connected server means "follow it"
  try {
    if (S.server) localStorage.setItem('litweb.server', S.server);
    else localStorage.removeItem('litweb.server');
  } catch {}
  S.desc = null;
  S.data = null;
  S.loadingKey = null;
  clearProgress(S);
  S.access = null;
  clearScene();
  history.replaceState(null, '', pageUrl());
}
/** The page's address without a view. The query names this window's server, so a reload or a new window keeps it. */
function pageUrl(language = demoLanguage()) {
  if (FILES) return location.pathname + location.search;
  const query = new URLSearchParams({ server: S.server || '' });
  if (language) query.set('lang', language);
  return `${location.pathname}?${query}`;
}
function pickServer(key) {
  closeServerMenu();
  if (key === viewServer()) return;
  resetView(key);
  lastNav = null;
  if (S.api) onState();
  renderAll();
}

$('server-pick').addEventListener('click', (e) => {
  if (e.target.closest('#server-btn')) $('server-menu').hidden ? openServerMenu() : closeServerMenu();
});
$('server-search').addEventListener('input', () => {
  srvSel = 0;
  renderServerMenu();
});
$('server-search').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    srvSel = (srvSel + (e.key === 'ArrowDown' ? 1 : -1) + srvItems.length) % Math.max(1, srvItems.length);
    renderServerMenu();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (srvItems[srvSel]) pickServer(srvItems[srvSel].key);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeServerMenu();
  } else if (e.key === 'Tab') closeServerMenu(false);
});
$('server-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-srv]');
  if (b) pickServer(srvItems[+b.dataset.srv].key);
});
document.addEventListener('mousedown', (e) => {
  if (!$('server-menu').hidden && !e.target.closest('#server-menu, #server-pick')) closeServerMenu(false);
});

function renderFoot() {
  const a = S.api;
  if (EXPORT) {
    $('foot').innerHTML =
      `<div class="foot-line">${t('Made with <a href="{url}" target="_blank" rel="noopener">Litescape</a>', { url: SITE })}</div>`;
    return;
  }
  if (a?.app) {
    $('foot').innerHTML = FILES
      ? `${FILES.single ? '' : `<div>${t('Files open on this device and are never uploaded.')}</div>`}<div class="foot-line">${t('Made with <a href="{url}" target="_blank" rel="noopener">Litescape</a>', { url: SITE })}</div>`
      : '';
    return;
  }
  if (!a?.inWorld) {
    $('foot').innerHTML = S.connected ? `<div class="foot-line">${t('Not in a world')}</div>` : '';
    return;
  }
  const server = t(
    a.singleplayer ? 'Singleplayer' : a.serverMod ? 'Server has the viewer' : 'Vanilla server: loaded chunks only',
  );
  const old = a.olderServer; // features newer than the server's mod are missing or fail there; say why
  const note =
    old &&
    t(
      old.version
        ? 'This server runs Litescape {theirs}, older than your {mine}. Update it to get the missing features.'
        : 'This server runs an older Litescape than your {mine}. Update it to get the missing features.',
      { theirs: old.version, mine: old.mine },
    );
  $('foot').innerHTML =
    `<div class="foot-line">${ICON.user}<b>${esc(a.player)}</b><span>· ${esc(dimName(a.dim))}</span></div>
    <div class="foot-line">${ICON.server}<span>${server}</span></div>${note ? `<p class="foot-note">${esc(note)}</p>` : ''}`;
}

/** The open view's name as the breadcrumb shows it, or undefined once it's gone. */
const viewName = (d) =>
  d.type === 'selection'
    ? S.api.selection?.name
    : d.type === 'placement'
      ? S.api.placements?.find((p) => p.id === d.id)?.name
      : d.type === 'file'
        ? S.api.files?.find((f) => f.id === d.id)?.name
        : findShared(d.id)?.name;

function renderTitle() {
  document.title = pageTitle(S.desc && S.api ? viewName(S.desc) : '', requests().length);
}

const reportLabels = {
  namespaces: t('Other namespaces'),
  note: t('Namespaces alone can’t tell you which mods or versions you need.'),
  unknown: t('Unknown block'),
};

function blockReportHtml({ namespaces, rows }) {
  if (!rows.length) return '';
  const limit = 8;
  const copy = `<button type="button" class="link" id="copy-block-report" aria-description="${t('Copy block report')}">${ICON.copy}${t('Copy all')}</button>`;
  const warning = `<span role="img" aria-label="${reportLabels.unknown}" data-tip="${reportLabels.unknown}">${ICON.alert}</span>`;
  return `<div class="block-report">
    <div class="panel-head"><h3>${t('Block IDs')}</h3>${copy}</div>
    ${rows
      .slice(0, limit)
      .map(
        ({ id, total, unknown }) =>
          `<div class="report-row"><span>${esc(id)}</span>${unknown ? warning : ''}<b class="num">${fmt.format(total)}</b></div>`,
      )
      .join('')}
    ${rows.length > limit ? `<div class="updated">${t('{n} more', { n: rows.length - limit })}</div>` : ''}
    ${namespaces.length ? `<p class="updated">${reportLabels.note}</p>` : ''}
  </div>`;
}

let lastChips = null;
function renderTop() {
  const d = S.desc,
    a = S.api,
    data = S.data;
  let crumbs = '';
  if (EXPORT) crumbs = `<strong>${esc(EXPORT.view.name)}</strong>`;
  else if (d && a && FILES?.single) crumbs = `<strong>${esc(viewName(d))}</strong>`;
  else if (d && a) {
    const group =
      d.type === 'shared'
        ? esc(serverInfo()?.name || t('Shared'))
        : t({ selection: 'Selection', placement: 'Your placements', file: 'Schematic files' }[d.type]);
    const name = viewName(d);
    crumbs = `<span class="muted">${group}</span>${name ? `<span class="sep">/</span><strong>${esc(name)}</strong>` : ''}`;
  }
  $('crumbs').innerHTML = crumbs;
  renderLook();
  renderTitle();
  let chips = '';
  if (data && d) {
    chips += `<span class="chip num">${dims(data.inner ? data.inner.slice(3) : data.size)}</span>`;
    if (data.notLoaded) {
      const pct = Math.max(1, Math.floor(100 * (1 - data.notLoaded / cells(data))));
      const why = t(
        data.source === 'server'
          ? 'Only chunks loaded on the server can be read.'
          : a?.serverMod
            ? 'Your client only knows nearby chunks, and server reads need operator permission.'
            : 'Your client only knows nearby chunks. Install the mod on the server for wider reads.',
      );
      chips += `<span class="chip warn" data-tip="${esc(why)}">${t('{pct}% loaded', { pct })}</span>`;
    } else if (data.source !== 'placement' && data.source !== 'shared' && data.source !== 'file') {
      chips += `<span class="chip" data-tip="${t(data.source === 'server' ? 'Read from the server' : 'Read from chunks your client has loaded')}">${t(data.source === 'server' ? 'From server' : 'Loaded chunks')}</span>`;
    }
    const asked = d.type === 'shared' && isLive() && findShared(d.id);
    if (asked && isPending(asked)) chips += `<span class="chip ask">${t('Needs your answer')}</span>`;
    if (S.layerMode === 'order' && data.build && S.step === steps().values.length) renderOrderEnd();
    if (S.counts && S.connected && isLive() && !S.statusErr && !S.materialsPending)
      chips += `<span class="chip live" data-tip="${t('Build progress updates every 2 seconds')}">${t(S.demo ? 'Simulated' : 'Live')}</span>`;
    if (d.type === 'shared' && !isLive())
      chips += `<span class="chip" data-tip="${esc(t("The copy you downloaded on your last visit. Build progress is live only while you're on this server."))}">${t('Saved copy')}</span>`;
    const unknown = data.blockReport.unknownCount;
    if (unknown)
      chips += `<span class="chip warn" data-tip="${esc(t("Litescape doesn't know these blocks, so they show as plain cubes."))}">${t('{n} unknown blocks', { n: unknown })}</span>`;
    if (S.connected === false) chips += `<span class="chip warn">${t('Offline')} · ${t('Retrying…')}</span>`;
    if (activeSwaps().length)
      chips += `<span class="chip accent" data-tip="${t('Blocks are replaced in this window only. See Replaced in this view.')}">${ICON.swap}${t('Modified')}</span>`;
  }
  if (data && SH.settings.enabled && SH.settings.pack) {
    const name = packName(SH.settings.pack);
    chips +=
      SH.status === 'compiling'
        ? `<button type="button" class="chip accent" data-open-shaders data-tip="${t('Open shader settings')}"><span class="spinner xs"></span>${esc(name)}</button>`
        : SH.status === 'error'
          ? `<button type="button" class="chip warn" data-open-shaders data-tip="${esc(SH.error || '')}">${t('{name} failed', { name: esc(name) })}</button>`
          : `<button type="button" class="chip accent" data-open-shaders data-tip="${t('Open shader settings')}">${ICON.sparkle}${esc(name)}</button>`;
  }
  if (chips !== lastChips) $('chips').innerHTML = lastChips = chips; // polls re-render every second
  enterStudio.hidden = !eligibleStudio();
  const has = !!data;
  if (!has && composing()) closeShot();
  for (const id of ['act-refresh', 'act-fit', 'act-measure', 'act-shot', 'act-record', 'act-export', 'act-shaders'])
    $(id).disabled = !has;
  $('act-shaders').setAttribute('aria-pressed', String(!!SH.settings.enabled));
  views.update($('overlay').hidden);
}

// Status polls re-render every 2 s; rewriting unchanged HTML would close open dropdowns and drop clicks.
let lastInspector = null;
function renderInspector() {
  if (COMPARISON) return;
  syncZones();
  if ($('settings').open) syncLangButton();
  const el = $('inspector');
  const d = S.desc,
    data = S.data,
    a = S.api;
  $('app').classList.toggle('idle', !data); // no view: give the space back to the canvas
  $('toggle-inspector').hidden = !data;
  syncPins();
  if (!data || !d || !a) {
    el.innerHTML = '';
    lastInspector = null;
    return;
  }
  const scrollTop = el.scrollTop;
  // Without shader packs there's one tab, so no tabs either.
  let h = noShaders()
    ? `<div class="tabs tabless"><span>${t('Details')}</span>`
    : `<div class="tabs"><div role="tablist" aria-label="${t('Panel')}">${[
        ['details', t('Details')],
        ['shaders', t('Shaders')],
      ]
        .map(
          ([k, l]) =>
            `<button type="button" role="tab" id="tab-${k}" aria-selected="${SH.tab === k}" aria-controls="inspector" tabindex="${SH.tab === k ? 0 : -1}" data-tab="${k}">${l}${k === 'shaders' && SH.settings.enabled ? `<span class="tab-dot" aria-label="${t('on')}"></span>` : ''}</button>`,
        )
        .join('')}</div>`;
  h += `<button type="button" class="icon-btn panel-close" id="close-inspector" aria-label="${t('Close')}">${ICON.x}</button></div>`;
  if (SH.tab === 'shaders' && !noShaders()) {
    h += renderShaders();
    if (h !== lastInspector) {
      redraw(el, h);
      lastInspector = h;
      el.scrollTop = scrollTop;
    }
    return;
  }

  const asked = d.type === 'shared' && isLive() ? findShared(d.id) : null;
  const load = asked && !asked.mine && a.litematica ? loadHtml(asked) : '';
  const showLoadFirst = load && answerOf(asked) === 'accepted';
  if (asked && isPending(asked) && !readOnly)
    h += `<section class="panel request"><div class="panel-head"><h3>${t('Share request')}</h3></div>
      <p class="updated" style="margin:0 0 10px">${t('{name} wants to share this with you. Accept to keep it in your list and follow the build.', { name: esc(asked.ownerName) })}</p>
      ${answerButtons(asked.id)}</section>`;
  if (showLoadFirst) h += `<section class="panel">${load}</section>`;

  const matShortcut =
    !zones?.focus && hasMaterials(data)
      ? `<button type="button" class="btn sm" id="jump-mats">${t('Materials')}${ICON.down}</button>`
      : '';
  h += suggestionsHtml(asked) + swapsHtml() + zonesHtml(zoneShare());
  const c = zones?.focus ? zones.report?.counts : S.counts;
  if (c) {
    const total = c[1] + c[2] + c[3] + c[4] + c[5] + c[6] + (c[7] || 0) + (c[8] || 0);
    const pct = total ? (100 * (c[1] + (c[7] || 0))) / total : 0;
    h += `<section class="panel"><div class="panel-head"><h3>${t('Build progress')}</h3><span class="row-meta num">${fmt.format(c[1] + (c[7] || 0))} / ${fmt.format(total)}</span></div>
      <div class="big-pct"><strong class="num">${pct >= 99.95 && pct < 100 ? '99.9' : pct.toFixed(pct === 100 || pct === 0 ? 0 : 1)}%</strong><span>${t(pct === 100 ? 'Complete' : 'placed')}</span>${matShortcut}</div>
      <div class="stack">${[1, 7, 8, 6, 3, 4, 5, 2].map((k) => (c[k] ? `<i style="width:${(100 * c[k]) / total}%;background:${STATUS[k].color}"></i>` : '')).join('')}</div>
      <div class="legend">${[1, 7, 2, 6, 3, 4, 8, 5]
        .filter((k) => c[k] || k <= 2)
        .map(
          (k) =>
            `<button type="button" data-legend="${k}"><span class="sw" style="background:${STATUS[k].color}"></span><span class="lbl">${STATUS[k].label}</span><span class="num">${fmt.format(c[k])}</span></button>`,
        )
        .join('')}</div>
      ${
        !zones?.focus && S.status && !S.materialsPending && data.act
          ? `<div class="ready${data.actBad ? '' : ' ok'}">${data.actBad ? ICON.alert : ICON.check}<span>${
              data.actBad
                ? t('Not ready to activate: {bad} of {n} redstone and container blocks are missing or wrong.', {
                    bad: fmt.format(data.actBad),
                    n: fmt.format(data.act),
                  })
                : t('Ready to activate: all {n} redstone and container blocks are right.', { n: fmt.format(data.act) })
            }</span></div>`
          : ''
      }
      <div class="seg filter-seg" role="radiogroup" aria-label="${t('Show blocks')}">${[
        ['all', t('All'), '1', t('Show all blocks')],
        ['remaining', t('Remaining'), '2', t('Show remaining blocks')],
        ['problems', t('Problems'), '3', t('Show problems only')],
      ]
        .map(
          ([k, l, key, tip]) =>
            `<button type="button" role="radio" aria-checked="${S.filter === k}" data-filter="${k}" data-tip="${tip}" data-key="${key}">${l}</button>`,
        )
        .join('')}</div>
      ${S.status ? walkHtml() : ''}
      <div class="sh-field"><span>${t('Show missing blocks as ghosts')}</span><button type="button" class="switch" role="switch" id="ghosts" aria-checked="${S.ghosts}" aria-label="${t('Show missing blocks as ghosts')}" data-tip="${t('Ghosts')}" data-key="G"></button></div>
      <div class="updated" id="updated-at">${esc(progressText(S, t))}</div>
    </section>`;
    if (!zones?.focus) h += substitutesHtml();
  } else if (d.type !== 'selection' && d.type !== 'file') {
    const why = !isLive()
      ? t("Build progress shows while you're on {server}.", { server: esc(serverInfo()?.name || t('its server')) })
      : esc(progressText(S, t));
    h += `<section class="panel"><div class="panel-head"><h3>${t('Build progress')}</h3></div><div class="updated">${why}</div></section>`;
  }

  const sh = d.type === 'shared' ? findShared(d.id) : null;
  const pl = d.type === 'placement' ? a.placements?.find((p) => p.id === d.id) : null;
  // With surroundings the view is bigger than the build; describe the build.
  const origin = data.inner ? data.origin.map((v, k) => v + data.inner[k]) : data.origin;
  const height = (data.inner ? data.inner[4] : data.size[1]) - 1;
  const facts = [
    [t('Size'), dims(data.inner ? data.inner.slice(3) : data.size)],
    [t('Blocks'), fmt.format(data.nonAir)],
  ];
  // An export without world coordinates counts from 0, 0, 0, which says nothing worth a row.
  if (EXPORT ? EXPORT.coords : !FILES)
    facts.push(
      [t('Origin'), origin.join(', ')],
      [t('Y levels'), t('{min} to {max}', { min: origin[1], max: origin[1] + height })],
    );
  // For portal linking: Nether X and Z are the Overworld's ÷ 8, Y is the same. Placements and selections are in the player's dimension.
  const dim = sh ? sh.dim : a.app ? null : a.dim;
  if (dim === 'minecraft:overworld')
    facts.push([t('In the Nether'), [Math.floor(origin[0] / 8), origin[1], Math.floor(origin[2] / 8)].join(', ')]);
  else if (dim === 'minecraft:the_nether')
    facts.push([t('In the Overworld'), [origin[0] * 8, origin[1], origin[2] * 8].join(', ')]);
  // Farms that need a biome (witch huts, drowned, slimes in swamps) are checked against these.
  if (data.biomes?.length) facts.push([t('Biomes'), data.biomes.map(nameOf).join(', ')]);
  if (d.type === 'selection') {
    facts.push([t('Source'), t(data.source === 'server' ? 'Server' : 'Your loaded chunks')]);
    if (data.notLoaded) facts.push([t('Not loaded'), t('{n} blocks', { n: data.notLoaded })]);
  }
  const author = sh?.author || pl?.author;
  if (author) facts.push([t('Author'), author]);
  if (sh) {
    facts.push([t('Shared by'), sh.mine ? t('You') : sh.ownerName]);
    if (!sh.manage || !isLive()) facts.push([t('Visible to'), accessText(sh)]);
    facts.push([t('Dimension'), dimName(sh.dim)]);
    facts.push([t('Shared'), new Date(sh.updated).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' })]);
  } else if (!a.app) facts.push([t('Dimension'), dimName(a.dim)]); // selections and placements are in the player's
  const made = releaseOf(data.dataVersion);
  if (made) facts.push(['Minecraft', made]);
  const { namespaces, unknownCount } = data.blockReport;
  if (namespaces.length) {
    const names = namespaces.slice(0, 8);
    if (namespaces.length > 8) names.push(t('{n} more', { n: namespaces.length - 8 }));
    facts.push([reportLabels.namespaces, names.join(', ')]);
  }
  if (unknownCount) facts.push([t('Unknown blocks'), fmt.format(unknownCount)]);
  if (data.palettes > 1) facts.push([t('Palettes'), t('Showing the first of {n}', { n: data.palettes })]);
  h += `<section class="panel"><div class="panel-head"><h3>${t('Overview')}${zones?.focus ? ` · ${t('Whole build')}` : ''}</h3>${S.counts ? '' : matShortcut}</div><dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd title="${esc(v)}">${esc(v)}</dd>`).join('')}</dl>`;
  h += blockReportHtml(data.blockReport);
  if (pl && !readOnly) {
    const busy = S.busy.has(pl.id) || !validAt(pl);
    if (a.singleplayer) h += previewHtml(pl, data);
    else if (a.terrain?.capture && !pl.sharedId)
      h += `<p class="updated">${t('Local preview is available in singleplayer only.')}</p>`;
    if (a.serverMod && pl.origin) h += positionHtml(pl);
    h += pl.sharedId
      ? `<div class="btn-row" style="margin:0 0 12px"><button class="btn" data-share-now="${esc(pl.id)}" ${busy ? 'disabled' : ''}>${ICON.share}${t('Update copy')}</button><button class="btn" data-unshare="${esc(pl.sharedId)}" data-key-of="${esc(pl.id)}">${ICON.stop}${t('Stop sharing')}</button></div>
         <p class="updated" style="margin:0 0 12px">${t('Shared. Use Update copy after you move or edit the placement.')}</p>`
      : `${a.terrain?.capture ? shareMarginHtml(pl) : ''}<div class="btn-row" style="margin:0 0 6px"><button class="btn primary" data-share-now="${esc(pl.id)}" ${!a.serverMod || busy ? 'disabled' : ''}>${ICON.share}${t(busy ? 'Sharing…' : 'Share to server')}</button></div>
         <p class="updated" style="margin:0 0 12px">${t(a.serverMod ? 'Only you can see it at first. Then choose who else can view it, follow the build and see who helped.' : 'The server needs Litescape to share schematics.')}</p>`;
  }
  if (!showLoadFirst) h += load;
  if ((sh?.manage ?? sh?.mine) && isLive())
    // `manage` is missing from servers on an older version of the mod
    h += `<div class="btn-row" style="margin:0 0 12px"><button class="btn" data-unshare="${esc(sh.id)}">${ICON.stop}${t('Stop sharing')}</button></div>`;
  h += '</section>';
  const shared = sh || (pl?.sharedId && findShared(pl.sharedId));
  if (shared) h += notesHtml(shared);
  if (EXPORT?.notes) h += notesHtml({ notes: EXPORT.notes });
  h += pinsHtml();
  h += changesHtml();
  if (shared) h += partsHtml(shared);
  if (shared) h += surroundingsHtml(shared);
  h += spawnHtml(shared);
  if (FARM_TEST && d.type === 'file') h += farmHtml(d, data);
  if (shared?.manage && isLive()) h += accessHtml(shared);
  h += hereHtml(shared);
  if (shared) h += contributorsHtml(shared, a.player);

  const q = S.matQuery.toLowerCase();
  const inv = S.api?.inv; // only from the game this page runs in, never in a shared or exported copy
  const board = claims.visible();
  const ticks = gathered();
  const checked = (m) => materialChecked(ticks, m.tick, data.legacyTicks.get(m.tick), data.spongeTicks?.[m.tick]);
  const pool = { ...inv }; // torches held count once, toward Torch or Wall Torch, not both
  const progress = materialsChecked();
  for (const m of data.mats) {
    m.remaining = materialRemaining(m, progress);
    m.have = S.status && m.remaining === null ? null : Math.min(pool[m.item] ?? 0, m.left);
    if (m.have) pool[m.item] -= m.have;
    m.need = m.have === null ? null : m.left - m.have;
    m.got = checked(m) || m.need === 0;
  }
  const mats = data.mats
    .filter((m) => m.total && (!q || matches(m.n, q)) && (!S.hideGot || !m.got))
    .sort((x, y) => x.got - y.got || (S.status ? y.left - x.left : 0) || y.total - x.total);
  const extra = S.hideItems ? [] : [...data.emats, ...data.cmats];
  for (const m of extra) {
    m.have = Math.min(pool[m.id] ?? 0, m.total);
    if (m.have) pool[m.id] -= m.have;
    m.need = m.total - m.have;
    m.got = checked(m) || m.need === 0;
  }
  const emats = extra
    .filter((m) => (!q || matches(m.id, q)) && (!S.hideGot || !m.got))
    .sort((x, y) => x.got - y.got || !!x.box - !!y.box || y.total - x.total);
  // Build progress doesn't match entities in the world, and the containers' rows count what to gather, so neither says how many are placed.
  const esub = t(S.status ? 'Entity item, not checked' : 'Entity item');
  const csub = t('In containers');
  const entityRows = emats
    .slice(0, 300)
    .map((m) => {
      const icon = textureUrl(m.sprite);
      const held = inv && S.haveNeed ? t('have {have}, need {need}', { have: m.have, need: m.need }) : '';
      const sub = [m.box ? csub : esub, held].filter(Boolean).join(' · ');
      return `<div class="mat-row"><input type="checkbox" class="mat-tick" data-tick="${esc(m.tick)}" ${checked(m) ? 'checked' : ''} aria-label="${t('Gathered: {name}', { name: esc(m.name) })}" data-tip="${t('Gathered')}"><div class="mat ent${m.got ? ' done' : ''}"><img alt=""${icon ? ` src="${icon}"` : ''}><span class="m-name">${esc(m.name)}<span class="m-sub">${sub}</span></span><span class="m-count"><b class="num">${fmt.format(m.total)}</b></span></div>${claimHtml(board, m)}</div>`;
    })
    .join('');
  const hiddenRows = Math.max(0, mats.length - 300) + Math.max(0, emats.length - 300);
  if (S.matMode === 'raw' && hasRaw()) h += rawHtml(data, q);
  else
    h += `<section class="panel">${matHeadHtml(data.mats.length + extra.length, `<label class="mat-hide"><input type="checkbox" id="mat-hide" ${S.hideGot ? 'checked' : ''}>${t('Hide what I have')}</label>${hideItemsHtml(data.emats.length + data.cmats.length)}`)}
    ${EXPORT && !lists.hasReadTicks() ? `<p class="updated warn-text" role="status">${t('Saved checkmarks are unavailable. Check your browser’s storage settings.')}</p>` : ''}
    ${board ? `<p class="updated">${board.full ? t('Claim limit reached. Someone needs to release a row first.') : t('Claim a row to tell teammates what you’re collecting. Your checkmarks stay private.')}</p>` : ''}
    <div class="mats">${mats
      .slice(0, 300)
      .map((m) => {
        const idx = data.mats.indexOf(m);
        let placed, count;
        if (!S.status) {
          placed = stacks(m.total, m.item, m.stack);
          count = `<b class="num">${fmt.format(m.total)}</b>`;
        } else if (m.remaining === null) {
          placed = t('Remaining unknown');
          count = t('{n} total', { n: m.total });
        } else {
          placed = t('{ok} of {total} placed', { ok: m.ok, total: m.total });
          count =
            m.remaining === 0
              ? `<span class="m-done">${ICON.check}</span>`
              : t('<b class="num">{n}</b> left', { n: m.remaining });
        }
        const held =
          inv && S.haveNeed && (!S.status || m.remaining > 0) && m.item !== 'minecraft:air'
            ? t('have {have}, need {need}', { have: m.have, need: m.need })
            : '';
        const sub = [!hasName(m.n) && esc(m.n), placed, held].filter(Boolean).join(' · ');
        const bar =
          m.remaining > 0 ? `<span class="mini-bar"><i style="width:${(100 * m.ok) / m.total}%"></i></span>` : '';
        return `<div class="mat-row"><input type="checkbox" class="mat-tick" data-tick="${esc(m.tick)}" ${checked(m) ? 'checked' : ''} aria-label="${t('Gathered: {name}', { name: esc(m.name) })}" data-tip="${t('Gathered')}"><button type="button" class="mat${m.got ? ' done' : ''}" data-mat="${idx}" aria-pressed="${S.iso === idx}"><img alt="" src="${matIcon(m)}"><span class="m-name">${esc(m.name)}${sub ? `<span class="m-sub">${sub}</span>` : ''}</span><span class="m-count">${count}</span>${bar}</button>${NO_GAME || S.preview ? '' : `<button type="button" class="row-action" data-swap="${esc(m.n)}" data-tip="${t('Replace…')}" aria-label="${t('Replace {block}…', { block: esc(m.name) })}">${ICON.swap}</button>`}${claimHtml(board, m)}</div>`;
      })
      .join(
        '',
      )}${entityRows}${hiddenRows ? `<div class="mats-more">${t('{n} more. Filter to find them.', { n: hiddenRows })}</div>` : ''}${!mats.length && !emats.length ? `<div class="mats-more">${t('No matching materials')}</div>` : ''}</div></section>`;

  const walking = /^walk-(prev|next)$/.test(document.activeElement?.id);
  if (h !== lastInspector) {
    const accepted = showLoadFirst && el.querySelector('.panel.request');
    // Progress rows can disappear above the list while someone is using it.
    const heading = $('materials');
    const matTop = heading?.closest('.panel').contains(document.activeElement) ? heading.offsetTop : null;
    // Keep the textarea's native Undo history while Save notes has the focus.
    const saving = shared && S.busy.has(`notes:${shared.id}`) && document.activeElement === $('save-notes');
    redraw(el, h, saving ? $('notes-edit') : null);
    lastInspector = h;
    if (accepted) el.scrollTop = 0;
    else el.scrollTop = matTop == null ? scrollTop : scrollTop + $('materials').offsetTop - matTop;
  }
  if (S.scrollToAccess && $('access')) {
    S.scrollToAccess = false;
    $('access').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (walking) $('walk-done')?.focus(); // the last problem is fixed, and the buttons are gone
}

/** A dimension's name; dimensions from mods and datapacks keep their id. */
const dimName = (d) =>
  d === 'minecraft:overworld'
    ? t('Overworld')
    : d === 'minecraft:the_nether'
      ? t('Nether')
      : d === 'minecraft:the_end'
        ? t('End')
        : d.replace('minecraft:', '');
// A coordinate the server doesn't know (the world spawn's Y) is left out.
const xyz = (p) => p.filter((v) => v != null).join(', ');

/**
 * The other parts of the same farm, often in another dimension, and where every portal in them leads. The owner
 * (or an operator) connects their schematics here; everyone who can see them reads the parts and the portal check.
 */
function partsHtml(sh) {
  const parts = (sh.links || []).map(findShared).filter(Boolean);
  const mine =
    sh.manage && isLive() ? sharedList().filter((s) => s.manage && s.id !== sh.id && !sh.links?.includes(s.id)) : [];
  const portalsHere =
    S.desc?.type === 'shared' && S.data?.palette.some((e) => e && /^minecraft:(nether|end)_portal$/.test(e.n));
  let h = '';
  if (parts.length || mine.length) {
    h += `<section class="panel" id="parts"><div class="panel-head"><h3>${t('Connected parts')}</h3></div>`;
    // A real link, so Cmd-click or middle-click opens the part in a new tab to view beside this one.
    for (const p of parts)
      h += `<div class="row"><span class="row-icon">${ICON.shared}</span>
        <span class="row-main"><a class="row-title row-link" href="#/shared/${encodeURIComponent(p.id)}">${esc(p.name)}</a><span class="row-sub">${esc(dimName(p.dim))} · ${esc(xyz(p.origin))}</span></span>
        ${sh.manage && isLive() ? `<button class="row-action" data-unlink="${esc(p.id)}" data-for="${esc(sh.id)}" data-tip="${t('Disconnect')}" aria-label="${t('Disconnect')}">${ICON.x}</button>` : ''}</div>`;
    if (mine.length) {
      const pick = mine.some((s) => s.id === S.linkPick) ? S.linkPick : mine[0].id;
      const busy = S.busy.has(`link:${sh.id}`);
      h += `<div class="part-add"><select class="opt-select" id="link-pick" aria-label="${t('Add a part')}">${mine.map((s) => `<option value="${esc(s.id)}"${s.id === pick ? ' selected' : ''}>${esc(dimName(s.dim))} · ${esc(s.name)}</option>`).join('')}</select>
        <button class="btn" id="link-add" data-link="${esc(pick)}" data-for="${esc(sh.id)}" ${busy ? 'disabled' : ''}>${ICON.plug}${t('Connect')}</button></div>`;
    }
    h += '</section>';
  }
  if (isLive() && (parts.length || portalsHere)) h += portalsHtml(sh);
  return h;
}

/** One line per lit portal: where it leads, problems first, with a short reason only when something is off. */
function portalsHtml(sh) {
  const r = S.portals.get(sh.id);
  if (!r) queueMicrotask(() => checkPortals(sh.id));
  const nameOf = (id) => esc(findShared(id)?.name || '?');
  // A part's name, cut to fit with the full name on hover; a fixed label like "New portal" never gets cut.
  const nm = (id) => `<span class="nm" title="${nameOf(id)}">${nameOf(id)}</span>`;
  const label = (s) => `<span class="nm fixed">${s}</span>`;
  const rows = (r?.list || []).map((p) => {
    let to = nm(p.in);
    const notes = [];
    let bad = !!p.others;
    // Without region access the server only sees loaded chunks, so "not there" may mean "not loaded".
    if (p.lands === 'portal' && !p.in) {
      [to, bad] = [label(t('Other portal')), true];
      notes.push(t('Not in this farm'));
    } else if (p.lands === 'portal' && !p.built)
      notes.push(t(p.loadedOnly ? 'Not built or not loaded' : 'Not built yet'));
    else if (p.lands === 'new') {
      [to, bad] = [label(t('New portal')), true];
      const radius = p.to === 'minecraft:the_nether' ? 16 : 128;
      // "Can" already hedges; for a loaded-only check the panel's last line says the rest wasn't checked.
      notes.push(
        p.in
          ? t('Can break blocks in {part}', { part: nameOf(p.in) })
          : t(p.loadedOnly ? 'None loaded within {r} blocks' : 'None within {r} blocks', { r: radius }),
      );
    } else if (p.lands === 'platform') to = label(t('End platform'));
    else if (p.lands !== 'portal') to = label(t('World spawn'));
    if (p.others) notes.push(t('{n} of {total} blocks go elsewhere', { n: p.others, total: p.blocks }));
    // The world spawn's height isn't known, and its line already names it.
    const at = p.lands === 'spawn' ? '' : ` ${esc(xyz(p.at))}`;
    const where = `<span class="nw">${esc(xyz(p.from))}</span> → <span class="nw">${esc(dimName(p.to))}${at}</span>`;
    // A row that lands in a part links to that spot there, so a click follows the portal and Cmd-click opens a tab.
    const go = p.in && p.at.every((v) => v != null);
    const tag = go ? `a href="#/shared/${encodeURIComponent(p.in)}/${p.at.join(',')}"` : 'div';
    return {
      bad,
      html: `<${tag} class="ready portal${bad ? '' : ' ok'}">${bad ? ICON.alert : ICON.check}<span class="pt"><span class="line">${nm(p.part)}→${to}</span>${notes.length ? `<span class="sub">${notes.join(' · ')}</span>` : ''}<span class="sub">${where}</span></span></${go ? 'a' : 'div'}>`,
    };
  });
  const bad = rows.filter((x) => x.bad).length;
  let meta = bad ? `<span class="chip warn">${t('{n} to fix', { n: bad })}</span>` : '';
  const busy = !r || r.busy; // the button stays put and spins, so the head doesn't shift
  meta += `<button class="icon-btn" data-check-portals="${esc(sh.id)}" data-tip="${t('Check again')}" aria-label="${t('Check again')}" ${busy ? 'disabled aria-busy="true"' : ''}>${busy ? '<span class="spinner xs"></span>' : ICON.retry}</button>`;
  let h = `<section class="panel" id="portals"><div class="panel-head"><h3>${t('Portals')}</h3><span class="head-meta">${meta}</span></div>`;
  if (r?.err) h += `<p class="updated" style="color:var(--danger)">${esc(r.err)}</p>`;
  else if (r?.list && !r.list.length) h += `<p class="updated">${t('No lit portals.')}</p>`;
  h += rows
    .sort((x, y) => y.bad - x.bad)
    .map((x) => x.html)
    .join('');
  if (r?.list?.some((p) => p.loadedOnly))
    h += `<p class="updated">${t('Only loaded chunks were checked. Operators can check the rest.')}</p>`;
  return `${h}</section>`;
}

async function checkPortals(id, retry) {
  if (S.portals.get(id)?.busy && !retry) return;
  S.portals.set(id, { ...S.portals.get(id), busy: true }); // the last answer stays on screen while it checks
  renderInspector();
  try {
    const r = await api(`api/portals?id=${encodeURIComponent(id)}`);
    S.portals.set(id, { list: r.portals });
  } catch (err) {
    // A part opened right after another hits the server's 2 s limit; try again after it.
    if (err.message === 'rate-limited') {
      setTimeout(() => S.portals.get(id)?.busy && checkPortals(id, true), 2100);
      return;
    }
    S.portals.set(id, { err: checkError(err) });
  }
  renderInspector();
}

async function link(id, other, linked) {
  const key = `link:${id}`;
  if (S.busy.has(key)) return;
  S.busy.add(key);
  renderInspector();
  try {
    await api(`api/link?id=${encodeURIComponent(id)}&other=${encodeURIComponent(other)}&linked=${linked}`, {
      method: 'POST',
    });
    S.api = await api('api/state'); // the server pushed the new list before it replied
    S.portals.delete(id);
    onState();
  } catch (err) {
    toast(t(linked ? "Couldn't connect the part" : "Couldn't disconnect the part"), err.message, { error: true });
  } finally {
    S.busy.delete(key);
    renderInspector();
  }
}

/** What the designer wants builders to know. The owner and operators edit it; everyone who can see it reads it. */
function notesHtml(sh) {
  const head = `<section class="panel" id="notes"><div class="panel-head"><h3>${t('Notes')}</h3>`;
  if (!sh.manage || !isLive()) return sh.notes ? `${head}</div><p class="notes">${esc(sh.notes)}</p></section>` : '';
  const draft = S.notes.get(sh.id) ?? sh.notes ?? '';
  const saving = S.busy.has(`notes:${sh.id}`);
  const dirty = draft.trim() !== (sh.notes || '');
  // The newline after <textarea> is dropped by the parser, so a note that starts with one keeps it.
  return `${head}${saving ? `<span class="row-meta">${t('Saving…')}</span>` : ''}</div>
    <textarea id="notes-edit" class="mat-filter notes-edit" data-for="${esc(sh.id)}" maxlength="4000" rows="5" aria-label="${t('Notes')}" placeholder="${t('Rates per hour, build order, how to turn it on')}">
${esc(draft)}</textarea>
    <div class="btn-row" style="margin:8px 0 6px"><button class="btn" id="save-notes" data-save-notes="${esc(sh.id)}" ${dirty && !saving ? '' : 'disabled'}>${ICON.check}${t('Save notes')}</button></div>
    <p class="updated" style="margin:0 0 12px">${t('Everyone who can see it reads these.')}</p></section>`;
}

async function saveNotes(id) {
  const key = `notes:${id}`;
  const notes = S.notes.get(id);
  if (notes === undefined || S.busy.has(key)) return;
  let accepted = false;
  S.busy.add(key);
  renderInspector();
  try {
    await api('api/notes', { method: 'POST', body: JSON.stringify({ id, notes }) });
    accepted = true;
    S.api = await api('api/state'); // the server pushed the new list before it replied
    if (S.notes.get(id) === notes) S.notes.delete(id); // unless they kept typing
    onState();
  } catch (err) {
    // After a rejection, an edit back to the saved text must not hide later updates from other builders.
    const current = findShared(id);
    if (!accepted && current && S.notes.get(id) === (current.notes || '')) S.notes.delete(id);
    toast(t("Couldn't save the notes"), err.message, { error: true });
  } finally {
    S.busy.delete(key);
    renderInspector();
  }
}

/** The X, Y and Z typed for a placement, or its origin when nothing was typed. */
function atOf(pl) {
  return S.at.get(pl.id) ?? pl.origin.map(String);
}
function validAt(pl) {
  if (!pl.origin) return true; // BuildPrint placements can't be moved from here
  return atOf(pl).every((v) => /^\s*-?\d{1,8}\s*$/.test(v));
}
function movedAt(pl) {
  return !!pl.origin && validAt(pl) && atOf(pl).some((v, k) => +v !== pl.origin[k]);
}

function positionHtml(pl) {
  const at = atOf(pl);
  const hint = !validAt(pl)
    ? `<span style="color:var(--danger)">${t('Use whole numbers for X, Y and Z.')}</span>`
    : movedAt(pl)
      ? t(pl.sharedId ? 'Update copy moves the placement here first.' : 'Sharing moves the placement here first.')
      : t("The placement's origin. Change it to share the schematic somewhere else.");
  return `<div class="updated" style="margin:0 0 4px">${t('Position')}</div><div class="at-row">${['X', 'Y', 'Z']
    .map(
      (k, i) =>
        `<label class="at-field"><span>${k}</span><input class="mat-filter" id="at-${i}" data-at="${i}" data-for="${esc(pl.id)}" inputmode="numeric" autocomplete="off" spellcheck="false" value="${esc(at[i])}" aria-invalid="${!/^\s*-?\d{1,8}\s*$/.test(at[i])}"></label>`,
    )
    .join('')}</div><p class="updated" style="margin:0 0 12px">${hint}</p>`;
}

/** Load in Litematica for someone else's shared schematic. */
function loadHtml(sh) {
  if (!sh.placement)
    return `<p class="updated" style="margin:0 0 12px">${t('{name} needs to update the copy before you can load it in Litematica.', { name: esc(sh.ownerName) })}</p>`;
  const busy = S.busy.has(`load:${sh.id}`);
  const help = sh.inGame
    ? t(
        'Litescape checks only the filename. Your placement may be out of date. To replace it, choose {remove}, then {load}. If you lose access or loading fails, the placement may stay removed.',
        { remove: `<b>${t('Remove from Litematica')}</b>`, load: `<b>${t('Load in Litematica')}</b>` },
      )
    : t('Adds it to Litematica at its shared position, with what goes in its chests and hoppers.');
  return `<div class="btn-row" style="margin:0 0 6px"><button class="btn ${sh.inGame ? '' : 'primary'}" id="load" data-load="${esc(sh.id)}" ${sh.inGame ? 'data-unload' : ''} ${busy ? 'disabled' : ''}>${sh.inGame ? ICON.stop + t('Remove from Litematica') : ICON.download + t(busy ? 'Loading…' : 'Load in Litematica')}</button></div>
    <p class="updated" style="margin:0 0 12px"><span>${help}</span></p>`;
}

async function loadInGame(id, unload) {
  const key = `load:${id}`;
  if (S.busy.has(key)) return;
  S.busy.add(key);
  renderInspector();
  try {
    await api(`api/${unload ? 'unload' : 'load'}?id=${encodeURIComponent(id)}`, { method: 'POST' });
    S.api = await api('api/state'); // show the new button now, not at the next poll
    onState();
    toast(
      t(unload ? 'Removed from Litematica' : 'Loaded in Litematica'),
      unload ? t('Its schematic file stays in your schematics folder.') : t('Find it in game where it was shared.'),
    );
  } catch (err) {
    toast(t(unload ? "Couldn't remove it" : "Couldn't load it in Litematica"), err.message, { error: true });
  } finally {
    S.busy.delete(key);
    renderInspector();
  }
}

const MARGINS = [0, 8, 16, 32, 64];
const READ_MAX = 4_194_304; // LitWeb.SERVER_READ_MAX

/** Blocks the server reads to capture m blocks around a box, clamped to the world's floor and ceiling like it does. */
function captureBlocks(lo, size, m) {
  const [floor, ceil] = S.api.terrain?.y || [-Infinity, Infinity];
  const h = Math.min(ceil, lo[1] + size[1] - 1 + m) - Math.max(floor, lo[1] - m) + 1;
  return (size[0] + 2 * m) * Math.max(0, h) * (size[2] + 2 * m);
}

/** Only a server capture is bound by the server’s maximum radius. */
function marginSeg(id, cur, lo, size, local = false) {
  return `<div class="seg filter-seg" role="radiogroup" aria-label="${t(local ? 'Preview surroundings' : 'Surroundings')}">${MARGINS.filter(
    (m) => local || m <= S.api.terrain.maxMargin,
  )
    .map((m) => {
      const n = m && captureBlocks(lo, size, m);
      const tip =
        n > READ_MAX
          ? t('Too large: {n} blocks, the limit is {max}', { n, max: READ_MAX })
          : m
            ? t('{m} blocks around it, {n} blocks in all', { m, n })
            : t('Only the schematic');
      return `<button type="button" role="radio" aria-checked="${cur === m}" aria-disabled="${n > READ_MAX}" ${local ? 'data-radius' : 'data-margin'}="${m}" data-for="${esc(id)}" data-tip="${tip}">${m || t('None')}</button>`;
    })
    .join('')}</div>`;
}

/** The margin picked for a placement before its first share: 16 blocks if that fits, else the most that does. */
function pickedMargin(pl) {
  if (S.margin.has(pl.id)) return S.margin.get(pl.id);
  const lo = [0, 1, 2].map((k) => Math.min(...pl.boxes.map((b) => Math.min(b[k], b[k + 3]))));
  const size = boxSize(pl.boxes);
  return [16, 8, 0].find((m) => m <= S.api.terrain.maxMargin && captureBlocks(lo, size, m) <= READ_MAX) ?? 0;
}

function previewHtml(pl, data) {
  const [offset, size] = pinBox(data);
  const lo = data.origin.map((v, k) => v + offset[k]);
  const info = data.previewUnavailable
    ? t('Preview unavailable')
    : data.previewRadius
      ? `${t('Loaded chunks')} · ${data.loaded}/${data.chunks}${data.loaded < data.chunks ? ` · ${t('Move closer and select the radius again.')}` : ''}`
      : t('Local preview only. Nothing is shared.');
  return `<div class="updated" style="margin:0 0 4px">${t('Preview surroundings')}</div>${marginSeg(pl.id, data.previewRadius ?? 0, lo, size, true)}
    <p class="updated" role="status" style="margin:0 0 12px">${info}</p>`;
}

function shareMarginHtml(pl) {
  const lo = [0, 1, 2].map((k) => Math.min(...pl.boxes.map((b) => Math.min(b[k], b[k + 3]))));
  const m = pickedMargin(pl);
  return `<div class="updated" style="margin:0 0 4px">${t('Surroundings to share')}</div>${marginSeg(pl.id, m, lo, boxSize(pl.boxes))}
    <p class="updated" style="margin:0 0 12px">${m ? t('Also captures the land and builds up to {m} blocks around it, from the chunks the server has loaded.', { m }) : t('Shares only the schematic.')}</p>`;
}

/** Coverage of the captured surroundings, how they're drawn, and Recapture for whoever manages the share. */
function surroundingsHtml(sh) {
  const canCapture = sh.manage && isLive() && S.api.terrain?.capture;
  if (!sh.margin && !canCapture) return '';
  let h = `<section class="panel" id="surroundings"><div class="panel-head"><h3>${t('Surroundings')}</h3>${sh.margin ? `<span class="row-meta">${t('{n} blocks', { n: sh.margin })}</span>` : ''}</div>`;
  if (sh.margin) {
    const inView = S.desc.type === 'shared' && S.data?.inner;
    if (inView)
      h += `<div class="seg filter-seg" role="radiogroup" aria-label="${t('Show surroundings')}">${[
        ['faded', t('Faded')],
        ['on', t('Full color')],
        ['off', t('Hidden')],
      ]
        .map(
          ([k, l]) =>
            `<button type="button" role="radio" aria-checked="${S.terrain === k}" data-terrain="${k}">${l}</button>`,
        )
        .join('')}</div>`;
    const missing = sh.chunks - sh.chunksCaptured;
    h += `<p class="updated" style="margin:0 0 8px">${t('Captured {when}. {done} of {total} chunks.', { when: ago(sh.captured), done: sh.chunksCaptured, total: sh.chunks })}</p>`;
    if (missing)
      h += `<p class="updated" style="margin:0 0 8px">${t("{n} chunks weren't loaded on the server, so they show empty. Go near them in game and recapture.", { n: missing })}</p>`;
    if (!inView && isLive())
      h += `<p class="updated" style="margin:0 0 8px">${t('Open it under Shared on this server to see them.')}</p>`;
  } else
    h += `<p class="updated" style="margin:0 0 8px">${t('Only the schematic is shared. Add the land around it so viewers see where it stands.')}</p>`;
  if (canCapture) {
    const m = S.margin.get(sh.id) ?? sh.margin;
    const busy = S.busy.has(`cap:${sh.id}`);
    const label = busy
      ? t('Capturing…')
      : m === sh.margin
        ? t('Recapture')
        : m
          ? t('Capture {m} blocks', { m })
          : t('Remove surroundings');
    h += `<div class="updated" style="margin:0 0 4px">${t('Blocks around it')}</div>${marginSeg(sh.id, m, sh.origin, sh.size)}<div class="btn-row" style="margin:0 0 12px"><button class="btn" data-recapture="${esc(sh.id)}" ${busy || (!m && !sh.margin) ? 'disabled' : ''}>${ICON.retry}${label}</button></div>`;
  } else if (sh.margin && sh.manage && isLive())
    // Removing needs no capture permission, and it's the way out when a moved placement can't be recaptured.
    h += `<div class="btn-row" style="margin:0 0 12px"><button class="btn" data-recapture="${esc(sh.id)}" data-remove ${S.busy.has(`cap:${sh.id}`) ? 'disabled' : ''}>${ICON.stop}${t('Remove surroundings')}</button></div>`;
  return `${h}</section>`;
}

/** The switch for spawnable-block marks, how many there are, and how far the view reaches. */
function spawnHtml(sh) {
  const margin = S.data?.previewRadius || (S.desc.type === 'shared' && sh?.margin);
  const label = t('Mark blocks mobs can spawn on');
  let h = `<section class="panel" id="spawning"><div class="panel-head"><h3>${t('Mob spawning')}</h3>${S.spawn && lightFits() ? `<span class="row-meta num">${fmt.format(S.spawnCount)}</span>` : ''}</div>
    <div class="sh-field"><span>${label}</span><button type="button" class="switch" role="switch" id="spawn-marks" aria-checked="${S.spawn && lightFits()}" aria-label="${label}" ${lightFits() ? '' : 'disabled'}></button></div>`;
  if (!lightFits())
    h += `<p class="updated" style="margin:0 0 8px">${t('Mob spawning marks work on builds of up to {n} blocks with the air.', { n: fmt.format(LIGHT_MAX) })}</p>`;
  else if (S.spawn) {
    h += `<p class="updated" style="margin:0 0 8px">${spawnText(S.data?.spawnRule)}</p>`;
    h += `<p class="updated" style="margin:0 0 8px">${margin ? t('Checks the {m} blocks of surroundings captured around it. A farm needs everything within 128 blocks of where you stand spawnproofed.', { m: margin }) : NO_GAME || S.api.singleplayer ? t('Checks only the blocks in this view.') : t('Checks only the blocks in this view. Share it with surroundings to check the land around it.')}</p>`;
    if (shaderOn())
      h += `<p class="updated" style="margin:0 0 8px">${t("The marks don't show while a shader pack is on.")}</p>`;
  }
  return `${h}</section>`;
}

/** The view's mob and its light rule, which the game picks for the view's dimension, then how to fix the marks. */
function spawnText(rule) {
  // Mods from before the rule judged every view for a zombie in the Overworld.
  const { id = 'minecraft:zombie', light = 0 } = rule || {};
  const [when, fix] =
    light >= 15
      ? [t('Any light'), t('Cover them or dig them out.')]
      : [
          light ? t('Block light {l} or less', { l: light }) : t('Block light 0'),
          t('Light them, cover them or dig them out.'),
        ];
  return `<span><span class="text">${esc(nameOf(id))}</span> · ${t('{when}. {fix}', { when, fix })}</span>`;
}

/** Blocks in the build whose id matches `re`, as ["x,y,z", block id], found once per view. */
function farmFind(d, key, re) {
  d.found ??= {};
  if (d.found[key]) return d.found[key];
  const out = [];
  eachBlock(d.sec, (i, p, _k, ...xyz) => {
    const e = d.palette[p];
    if (e && !e.t && re.test(e.n)) out.push([i, xyz.map((v, a) => d.origin[a] + v).join(','), e.n]);
  });
  d.found[key] = out.sort((a, b) => a[0] - b[0]).map(([, at, n]) => [at, n]);
  return d.found[key];
}
const farmTriggers = (d) => farmFind(d, 'triggers', /^minecraft:(lever|\w+_button)$/);
// Furnaces aren't here: each of their slots has a job, so they're fed through hoppers like in a real build.
const farmContainers = (d) =>
  farmFind(d, 'containers', /^minecraft:(chest|trapped_chest|barrel|hopper|dropper|dispenser|(\w+_)?shulker_box)$/);
/** The picked blocks (`picked` is a Set or Map keyed "x,y,z") as ["x,y,z", block id], numbered in the order they were picked. */
function farmPicked(d, find, picked) {
  const names = new Map(find(d));
  return [...picked.keys()].filter((at) => names.has(at)).map((at) => [at, names.get(at)]);
}
/** What a container can be kept full of: things to smelt, and fuel. */
const FEED_ITEMS = [
  'raw_iron',
  'raw_gold',
  'raw_copper',
  'cobblestone',
  'sand',
  'kelp',
  'cactus',
  'oak_log',
  'potato',
  'beef',
  'coal',
  'charcoal',
  'coal_block',
  'blaze_rod',
  'dried_kelp_block',
  'bamboo',
];

/** The palette entry at world x, y, z in the view, or null outside it. */
function blockAtWorld(d, [x, y, z]) {
  const [sx, sy, sz] = d.size;
  const [lx, ly, lz] = [x - d.origin[0], y - d.origin[1], z - d.origin[2]];
  if (lx < 0 || ly < 0 || lz < 0 || lx >= sx || ly >= sy || lz >= sz) return null;
  return d.palette[blockXYZ(d.sec, lx, ly, lz)];
}

const farmLive = (f) => ['server', 'sent', 'clearing', 'baseline', 'pasting', 'loading', 'running'].includes(f.state);
// A void test world gets one biome around the farm; these are the ones farms are usually built for.
const BIOMES = {
  'minecraft:overworld': [
    'plains',
    'desert',
    'swamp',
    'mangrove_swamp',
    'forest',
    'dark_forest',
    'taiga',
    'snowy_plains',
    'ocean',
    'river',
    'beach',
    'jungle',
    'badlands',
    'savanna',
    'mushroom_fields',
    'deep_dark',
  ],
  'minecraft:the_nether': ['nether_wastes', 'soul_sand_valley', 'crimson_forest', 'warped_forest', 'basalt_deltas'],
  'minecraft:the_end': ['the_end', 'end_highlands', 'end_midlands', 'small_end_islands', 'end_barrens'],
};

/** Farm time as minutes, or hours once it passes one. */
function farmTime(ticks) {
  const [unit, n] = ticks < 72000 ? ['minute', ticks / 1200] : ['hour', ticks / 72000];
  return new Intl.NumberFormat(lang, { style: 'unit', unit, maximumFractionDigits: unit === 'hour' ? 1 : 0 }).format(n);
}
const ms = (n) => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(n);

function canRunFarm() {
  return currentFarmView() && S.farmFor === keyOf(S.desc) && !S.data.swapped && (S.farm.eula || S.farmAgree);
}

/**
 * The farm test, in the Litescape app: the AFK spot and the levers and buttons, chosen in the view, then a run on the
 * app's test server, and what the build's containers gained and what the farm costs a server per tick.
 */
function farmHtml(d, data) {
  const key = keyOf(d);
  if (S.farmFor !== key) {
    S.farmFor = key;
    S.farmFlip.clear();
    S.farmFeed.clear();
    S.farmAfk = null;
    S.farmAfkBlocked = null;
    S.farmHot = null;
    S.farmRefused = '';
  }
  const f = S.farm.id === d.id && S.farm.modified === data.modified ? S.farm : {};
  const live = farmLive(f);
  const off = live ? 'disabled' : '';
  let h = `<section class="panel" id="farm"><div class="panel-head"><h3>${t('Farm test')}</h3></div>
    <p class="updated" style="margin:0 0 8px">${t('Runs this farm on a test server in the background and counts what its chests and hoppers collect. Mobs and minecarts in the schematic are left out.')}</p>`;
  // jobOf (farm.js) refuses these, so say so before anyone fills the form in.
  if (!live && cells(data) > 16_777_216)
    return `${h}<p class="updated" style="margin:0">${t('The test server takes builds of up to 16,777,216 blocks with the air')}</p></section>`;

  // Three pickers that work alike: a heading with Choose in 3D, a hint while picking, then one row per picked block with
  // the numbered badge its label in the view carries, so nobody has to read coordinates.
  if (shaderOn() && (S.pickMode || S.farmAfk || S.farmFlip.size || S.farmFeed.size))
    h += `<p class="updated farm-hint">${t("The marks don't show while a shader pack is on.")}</p>`;
  const picker = (kind, title, hint) => {
    const on = S.pickMode === kind;
    const label = on ? (kind === 'afk' ? t('Cancel') : t('Done')) : t('Choose in 3D');
    const refused = on && S.farmRefused;
    return `<div class="sh-field farm-head"><span>${title}</span><button class="link" id="farm-pick-${kind}" aria-pressed="${on}" ${off}>${label}</button></div>${
      on ? `<p class="updated farm-hint">${hint}</p>` : ''
    }${refused ? `<p class="updated farm-hint" style="color:var(--danger)">${esc(S.farmRefused)}</p>` : ''}`;
  };
  const remove = (attr, name) =>
    `<button type="button" class="icon-btn sm" ${attr} aria-label="${esc(t('Remove {block}', { block: name }))}" data-tip="${t('Remove')}" ${off}>${ICON.x}</button>`;
  const none = (text) => `<p class="updated farm-hint">${text}</p>`;
  const row = (kind, at, n, name, control) =>
    `<div class="farm-row${S.farmHot === at ? ' hot' : ''}" data-farm-mark="${at}"><span class="farm-badge" data-kind="${kind}">${n}</span><span class="farm-name">${esc(name)}</span>${control}</div>`;

  h += picker('afk', t('AFK spot'), t('Click the block to stand on.'));
  if (S.farmAfkBlocked)
    h += `<p class="updated farm-hint" style="color:var(--danger)">${esc(t('{block} is in the way, marked red in the view. Click a block with two free blocks above it.', S.farmAfkBlocked))}</p>`;
  if (S.farmAfk)
    h += row(
      'afk',
      S.farmAfk,
      '',
      t('On {block}', { block: S.farmAfkOn }),
      remove('id="farm-clear-afk"', t('AFK spot')),
    );
  else if (S.pickMode !== 'afk') h += none(t('Not set, so no mobs spawn.'));

  if (farmTriggers(data).length) {
    h += picker(
      'flip',
      t('Levers and buttons to use'),
      t('Click the levers and buttons the test should pull or press once the farm is built.'),
    );
    const flipped = farmPicked(data, farmTriggers, S.farmFlip);
    flipped.forEach(([at, n], i) => {
      h += row('flip', at, i + 1, nameOf(n), remove(`data-farm-flip="${at}"`, `${nameOf(n)} ${i + 1}`));
    });
    if (!flipped.length && S.pickMode !== 'flip') h += none(t('None, so the farm runs as built.'));
  }

  const containers = farmContainers(data);
  if (containers.length) {
    h += picker(
      'feed',
      t('Containers to keep full'),
      t(
        'Click chests, barrels and hoppers in the view to keep them full of an item, like raw iron and coal for furnaces.',
      ),
    );
    const fed = farmPicked(data, farmContainers, S.farmFeed);
    if (!fed.length && S.pickMode !== 'feed') h += none(t('None, so every container starts empty.'));
    fed.forEach(([at, n], i) => {
      const name = `${nameOf(n)} ${i + 1}`;
      const items = FEED_ITEMS.map(
        (it) =>
          `<option value="minecraft:${it}" ${S.farmFeed.get(at) === `minecraft:${it}` ? 'selected' : ''}>${esc(nameOf(`minecraft:${it}`))}</option>`,
      ).join('');
      h += row(
        'feed',
        at,
        i + 1,
        nameOf(n),
        `<select class="opt-select" data-farm-feed="${at}" aria-label="${esc(t('Keep {name} full of', { name }))}" ${off}>${items}</select>${remove(`data-farm-unfeed="${at}"`, name)}`,
      );
    });
  }

  const runFor = [
    [12000, farmTime(12000)],
    [72000, farmTime(72000)],
    [24 * 72000, farmTime(24 * 72000)],
  ];
  h += `<div class="sh-field"><span>${t('Run for')}</span></div><div class="seg" role="radiogroup" aria-label="${t('Run for')}" style="margin:0 0 8px">${runFor
    .map(
      ([n, l]) =>
        `<button type="button" role="radio" aria-checked="${S.farmTicks === n}" data-farm-ticks="${n}" ${off}>${esc(l)}</button>`,
    )
    .join('')}</div>`;
  const dims = Object.keys(BIOMES);
  h += `<div class="sh-field"><span>${t('Dimension')}</span><select class="opt-select" id="farm-dim" aria-label="${t('Dimension')}" ${off}>${dims
    .map((k) => `<option value="${k}" ${S.farmDim === k ? 'selected' : ''}>${esc(dimName(k))}</option>`)
    .join('')}</select></div>
    <div class="sh-field"><span>${t('Biome')}</span><select class="opt-select" id="farm-biome" aria-label="${t('Biome')}" ${off}>${BIOMES[
      S.farmDim
    ]
      .map(
        (b) =>
          `<option value="minecraft:${b}" ${S.farmBiome === `minecraft:${b}` ? 'selected' : ''}>${esc(nameOf(`minecraft:${b}`))}</option>`,
      )
      .join('')}</select></div>`;
  if (!f.eula && !S.farm.eula)
    h += `<label class="sh-field"><span>${t('I agree to the <a href="https://aka.ms/MinecraftEULA" target="_blank">Minecraft EULA</a>')}</span><input type="checkbox" id="farm-agree" ${S.farmAgree ? 'checked' : ''}></label>`;
  if (!live && data.swapped) {
    h += `<p class="updated" id="farm-unsaved">${t('Farm tests use the saved file. Your block replacements are only in this preview.')}</p>
      <div class="btn-row" style="flex-wrap:wrap">
        ${data.canSaveReplacements ? saveSwapsButton(t('Save a copy…')) : ''}
        <button type="button" class="btn sm" data-swap-reset>${t('Reset replacements')}</button>
      </div>`;
  }
  h += `<div class="btn-row" style="margin:4px 0 8px">${
    live
      ? `<button class="btn" id="farm-stop">${ICON.stop}${t('Stop test')}</button>`
      : `<button class="btn primary" id="farm-run" ${canRunFarm() ? '' : 'disabled'} ${data.swapped ? 'aria-describedby="farm-unsaved"' : ''}>${ICON.retry}${t('Run test')}</button>`
  }</div>`;

  const note = (text, danger) =>
    `<p class="updated" style="margin:0 0 8px${danger ? ';color:var(--danger)' : ''}">${text}</p>`;
  const error = data.farmError || (f.state === 'error' && f.error);
  if (error) h += note(esc(t('The farm test stopped: {error}', { error: t(error) })), true);
  if (f.state === 'server' || f.state === 'sent') h += note(t('Starting the test server…'));
  if (f.state === 'clearing' || f.state === 'baseline' || f.state === 'loading') h += note(t('Getting ready…'));
  if (f.state === 'pasting') h += note(t('Building the copy… {pct}%', { pct: Math.floor(100 * f.progress) }));
  if (!f.ticks) return `${h}</section>`;

  const hours = f.ticks / 72000;
  const speed = f.seconds ? Math.round(f.ticks / 20 / f.seconds) : 0;
  h += note(
    t('{time} of {total} farm time, {speed}× game speed', {
      time: farmTime(f.ticks),
      total: farmTime(f.target),
      speed: fmt.format(speed),
    }),
  );
  if (f.afk || f.mobs) h += note(t('{n} mobs around the farm', { n: f.mobs }));
  const rate = (n) => fmt.format(hours ? Math.round((10 * n) / hours) / 10 : 0); // one decimal, so a slow farm doesn't read 0
  const picked = f.items.filter(([id]) => S.farmTargets.has(id));
  if (picked.length)
    h += `<div class="big-pct"><strong class="num">${rate(picked.reduce((sum, [, , n]) => sum + n, 0))}</strong><span>${t('selected items an hour')}</span></div>`;
  else if (f.items.length) h += note(t('Select the items you farm to add up their rate.'));
  else h += note(t('Nothing has reached its containers yet.'));
  // What this run was fed, from the server, so changing the rows afterwards doesn't change the results
  if (f.fed?.length)
    h += note(
      esc(
        t("{items} go into the farm, so they aren't counted.", {
          items: new Intl.ListFormat(lang).format(f.fed.map(nameOf)),
        }),
      ),
    );
  h += `<div class="mats" style="margin-bottom:12px">${f.items
    .map(([id, , n]) => {
      const on = S.farmTargets.has(id);
      return `<button type="button" class="mat" data-farm-item="${esc(id)}" aria-pressed="${on}"><span>${on ? ICON.check : ''}</span><span class="m-name">${esc(nameOf(id))}<span class="m-sub num">${fmt.format(n)}</span></span><span class="m-count">${t('<b class="num">{n}</b> an hour', { n: rate(n) })}</span></button>`;
    })
    .join('')}</div>`;

  // Furnaces, smokers and blast furnaces against their top speed, which depends on the recipe, the block and its fuel.
  if (f.smelting) {
    const { furnaces, smelted, top } = f.smelting;
    const pct = hours ? Math.min(100, Math.round((100 * smelted) / hours / top)) : 0; // the top assumes a furnace's 10 s until one cooks
    h += `<div class="panel-head"><h3>${t('Smelting')}</h3></div>
      <div class="big-pct"><strong class="num">${rate(smelted)}</strong><span>${t('items smelted an hour')}</span></div>
      <div class="stack"><i style="width:${pct}%;background:var(--accent)"></i></div>
      ${note(t('{n} furnaces, {pct}% of their top speed of {top} an hour.', { n: furnaces, pct, top: fmt.format(top) }))}`;
  }

  // What the farm adds to every tick, measured against the same server without it. A tick may take 50 ms before a server lags.
  if (f.msTick != null && f.msBase != null) {
    const cost = Math.max(0, Math.round(10 * (f.msTick - f.msBase)) / 10); // one decimal, so every figure below agrees
    h += `<div class="panel-head"><h3>${t('Server cost')}</h3></div>
      <div class="big-pct"><strong class="num">${ms(cost)}</strong><span>${t('ms per tick')}</span></div>
      <div class="stack"><i style="width:${Math.min(100, cost * 2)}%;background:var(--accent)"></i></div>
      ${note(t('This farm adds {ms} ms to every tick, {pct}% of the 50 ms a tick may take.', { ms: ms(cost), pct: ms(cost * 2) }))}
      ${
        cost === 0 // nothing to warn about
          ? ''
          : note(
              cost >= 50
                ? t('That is more than a whole tick, so any server running it lags.')
                : t('A server whose ticks already take more than {ms} ms would start to lag with it.', {
                    ms: ms(50 - cost),
                  }),
            )
      }`;
  }
  return `${h}</section>`;
}

/** The AFK spot and the chosen levers and buttons, drawn in the view. */
const farmMarks = new THREE.Group();
farmMarks.renderOrder = 11;
scene.add(farmMarks);
// Labels over the marked blocks, in the colours of their rows' badges; placed again whenever the view renders.
const farmTagLayer = document.createElement('div');
farmTagLayer.className = 'farm-tags';
$('stage').append(farmTagLayer);
let farmTags = []; // { el, p: THREE.Vector3, hot } in the marks' coordinates
const tagAt = new THREE.Vector3();

// Notes pinned to blocks: numbered buttons in one layer over the view, shown only where their block can be seen.
const pinLayer = document.createElement('div');
pinLayer.className = 'farm-tags';
$('stage').append(pinLayer);
let pinMarks = [], // { el, i: view index, p: THREE.Vector3 }
  pinSig = '';
const pinAt = new THREE.Vector3();
const PIN_SPOTS = [
  [0, 0],
  [0.3, 0.3],
  [0.3, -0.3],
  [-0.3, 0.3],
  [-0.3, -0.3],
];
const pinDir = new THREE.Vector3();

/** Where this view's notes live, from this view's schematic corner: its share, the exported file, or this browser. */
function pinSource(localPins = lists.pins) {
  if (EXPORT) return { list: EXPORT.pins || [], off: [0, 0, 0] };
  const pl = S.desc?.type === 'placement' && S.api?.placements?.find((p) => p.id === S.desc.id);
  const sh = S.desc?.type === 'shared' ? findShared(S.desc.id) : pl?.sharedId && findShared(pl.sharedId);
  const d = S.data;
  if (!sh) {
    // One selection key covers every box it moves to, so its notes keep their place in the world.
    const off = S.desc?.type === 'selection' && d ? d.origin.map((v, a) => -v - pinBox(d)[0][a]) : [0, 0, 0];
    const local = localPins(keyOf(S.desc));
    return { list: shiftPins(local, off), local, off, edit: !readOnly };
  }
  // A placement folded into a bigger share sits inside it; the share's notes count from the share's corner.
  const off =
    pl && d && String(sh.size) !== String(pinBox(d)[1]) // same size: moved, not folded, like the server's Update copy
      ? sh.origin.map((v, a) => v - d.origin[a] - pinBox(d)[0][a])
      : [0, 0, 0];
  return {
    list: shiftPins(sh.pins || [], off),
    off,
    sh,
    edit: !!sh.manage && isLive() && !readOnly && Array.isArray(sh.pins),
  }; // older servers have no pins
}
const lists = localLists(() =>
  toast(t('Unsaved changes'), t('Local notes and ticks may be lost on reload.'), { error: true }),
);
let renderedPins = [];
let markerPins = [];
/** The schematic's corner in the view and its size: surroundings put it off the view's own corner. */
const pinBox = (d) => (d.inner ? [d.inner.slice(0, 3), d.inner.slice(3)] : [[0, 0, 0], d.size]);

/** Builds the markers again when the notes, the ticks or the view change. */
function syncPins() {
  const d = S.data;
  const { list } = pinSource();
  markerPins = list;
  const done = gathered();
  const sig = JSON.stringify([
    keyOf(S.desc),
    !!S.vis,
    d?.size,
    d?.inner,
    list,
    list.map((p) => done.has(`pin:${p.at}`)),
  ]);
  if (sig === pinSig) return;
  pinSig = sig;
  pinLayer.replaceChildren();
  pinMarks = [];
  if (!d || !S.vis) return;
  const [c, size] = pinBox(d);
  const [sx, , sz] = d.size;
  list.forEach((p, k) => {
    if (p.at.some((v, a) => v < 0 || v >= size[a])) return; // outside this view's part of the share
    const [x, y, z] = p.at.map((v, a) => v + c[a]);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `pin-tag${done.has(`pin:${p.at}`) ? ' done' : ''}`;
    el.textContent = k + 1;
    el.setAttribute('aria-label', t('Note {n}: {text}', { n: k + 1, text: p.text }));
    el.addEventListener('click', () => goPin(pinTarget(markerPins, k)));
    pinLayer.append(el);
    pinMarks.push({ el, i: (y * sz + z) * sx + x, p: new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5) });
  });
  needsRender = true;
}

/** Puts each marker over its block, hidden when the block is off screen, sliced away or behind other blocks. */
function placePins() {
  if (!pinMarks.length || !S.data || !S.vis) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  // Seen when a ray to a point on one of the faces that turn to the camera meets it first: a roof step can hide the rest.
  const seen = (i, p) => {
    const to = camera.isOrthographicCamera ? camera.getWorldDirection(pinDir) : pinDir.copy(p).sub(camera.position);
    return [0, 1, 2].some((k) => {
      const side = -Math.sign(to.getComponent(k));
      return (
        side !== 0 &&
        PIN_SPOTS.some(([u, v]) => {
          pinAt.copy(p).setComponent(k, p.getComponent(k) + side * 0.49);
          pinAt.setComponent((k + 1) % 3, pinAt.getComponent((k + 1) % 3) + u);
          pinAt.setComponent((k + 2) % 3, pinAt.getComponent((k + 2) % 3) + v).project(camera);
          return voxelAtNdc(pinAt.x, pinAt.y)?.i === i;
        })
      );
    });
  };
  for (const { el, i, p } of pinMarks) {
    tagAt.copy(p).project(camera);
    const on = !!S.vis?.[slot(S.data.sec, i)] && tagAt.z <= 1 && Math.abs(tagAt.x) <= 1 && Math.abs(tagAt.y) <= 1;
    el.hidden = !(on && seen(i, p));
    if (!el.hidden)
      el.style.transform = `translate(${((tagAt.x + 1) / 2) * w}px, ${((1 - tagAt.y) / 2) * h}px) translate(-50%, -50%)`;
  }
}

/** Turns the camera to the displayed note's block and marks its current row. */
function goPin(original) {
  const d = S.data;
  if (!d) return;
  const { list } = pinSource();
  const k = pinIndex(list, original);
  if (k < 0) return renderInspector();
  const p = list[k];
  const [c] = pinBox(d);
  S.pinOpen = k;
  S.pendingFit = false;
  S.focus = { key: keyOf(S.desc), at: p.at.map((v, a) => d.origin[a] + c[a] + v) };
  focusBlock();
  renderInspector();
  say(t('Note {n}: {text}', { n: k + 1, text: p.text }));
}

// The same placement can start sharing notes without changing its boxes. Remember where Enter would save.
function pinDestination({ sh, off }) {
  return JSON.stringify([S.data.scope, sh && [sh.id, sh.owner, sh.dim, sh.hash], off]);
}

/** The block clicked while picking where a new note goes. */
function pinBlock(hit) {
  const d = S.data;
  const [c, size] = pinBox(d);
  const at = hit && [hit.x - c[0], hit.y - c[1], hit.z - c[2]];
  if (!at || at.some((v, a) => v < 0 || v >= size[a])) return; // the surroundings aren't part of the build
  S.pinPick = false;
  canvas.style.cursor = '';
  // A selection can move while the note form is open. Keep local drafts in storage coordinates.
  const pos = S.desc.type === 'selection' ? at.map((v, a) => v + c[a] + d.origin[a]) : at;
  S.pinDraft = { at: pos, text: '', k: -1, destination: pinDestination(pinSource()) };
  renderInspector();
  // Not before the click this tap ends with, which would press whatever the panel shows under the finger
  const write = () => {
    toggle('inspector', true);
    $('pin-text')?.focus();
  };
  canvas.addEventListener('click', write, { once: true });
}

async function savePin({ sh, off, list, local }, index, after) {
  const toSource = (pin) => ({ at: pin.at.map((value, axis) => value - off[axis]), text: pin.text });
  S.pinOpen = -1; // the numbers may have moved
  const focused = () => $('pins')?.contains(document.activeElement);
  let here = focused();
  if (sh) {
    const view = keyOf(S.desc);
    const server = viewServer();
    const draft = S.pinDraft;
    const text = draft?.text;
    const pins = list.map(toSource);
    if (!after) pins.splice(index, 1);
    else if (index < 0) pins.push(toSource(after));
    else pins[index] = toSource(after);
    S.busy.add('pins');
    renderInspector();
    try {
      await api('api/pins', { method: 'POST', body: JSON.stringify({ id: sh.id, pins }) });
      const state = await api('api/state').catch(() => null);
      here = focused(); // before a deleted note's button goes
      if (state) {
        S.api = state;
        onState();
      } else if (isLive() && viewServer() === server) {
        // The write succeeded. Use its list until the next poll unless a poll already brought different notes.
        const current = findShared(sh.id);
        if (current && current.hash === sh.hash && JSON.stringify(current.pins) === JSON.stringify(sh.pins))
          current.pins = pins;
      }
    } catch (err) {
      toast(t("Couldn't save the notes"), err.message, { error: true });
      return;
    } finally {
      S.busy.delete('pins');
      renderInspector();
    }
    // The viewer can restore another build's unsaved draft while the request is in flight.
    if (keyOf(S.desc) !== view || S.pinDraft !== draft || draft?.text !== text) return;
  } else {
    lists.changePin(keyOf(S.desc), pinTarget(local, index), after);
  }
  if (here) return cancelPin(); // which keeps the focus among the notes
  clearPinDraft();
  renderInspector();
}

function clearPinDraft() {
  if (S.pinDraft?.held) lists.holdDraft(keyOf(S.desc), null);
  S.pinDraft = null;
}

function savePinDraft() {
  const dr = S.pinDraft;
  const text = dr?.text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim(); // one line of plain text, as the server keeps it
  if (!text || S.busy.has('pins')) return;
  const source = pinSource();
  let index = -1;
  if (dr.k >= 0) {
    index = pinIndex(source.list, dr.original);
    if (index < 0 && source.sh && dr.sharedId === source.sh.id) index = editedPin(source.list, dr);
    else if (index < 0) {
      if (text === dr.was) return cancelPin();
      dr.held = true;
      lists.holdDraft(keyOf(S.desc), dr);
      renderInspector();
      $('pin-text')?.focus();
      return;
    }
  }
  savePin(source, index, { at: dr.at, text });
}

// The Retry button disappears on activation. A later focus move belongs to the player, even if that control disappears too.
document.addEventListener('focusin', () => {
  if (S.pinRetry?.token) S.pinRetry = null;
});

function resumePinEdit() {
  const retry = S.pinRetry;
  S.pinRetry = null;
  const input = $('pin-text');
  const source = pinSource();
  if (
    !looking() ||
    document.activeElement !== document.body ||
    S.data.scope !== S.sig ||
    retry.draft !== S.pinDraft ||
    !source.edit ||
    retry.draft.destination !== pinDestination(source) ||
    (retry.draft.original && pinIndex(source.list, retry.draft.original) < 0) ||
    !input?.getClientRects().length ||
    input.value !== retry.text
  )
    return;
  input.focus();
  input.setSelectionRange(...retry.range);
}

/** Closes the note form, or stops picking a block for a note, and goes back to the button that opened it. */
function cancelPin() {
  const k = S.pinDraft?.k ?? -1;
  if (S.pinPick) canvas.style.cursor = '';
  S.pinPick = false;
  clearPinDraft();
  renderInspector();
  $('inspector')
    .querySelector(k >= 0 ? `[data-pin-edit="${k}"]` : '[data-pin-add]')
    ?.focus();
}

/** The panel's buttons for the notes; true when `el` was one of them. */
function pinClick(el) {
  const old = el.closest('[data-move-notes]')?.dataset.moveNotes;
  if (old) {
    FILES.moveNotes(S.desc.id, old, lists);
    renderInspector();
    return true;
  }
  const b = el.closest(
    '[data-pin-go], [data-pin-done], [data-pin-edit], [data-pin-del], [data-pin-add], [data-pin-save], [data-pin-cancel]',
  );
  if (!b) return false;
  if (S.pinDraft?.held && ('pinEdit' in b.dataset || 'pinDel' in b.dataset)) {
    $('pin-text')?.focus();
    return true;
  }
  const row = b.dataset.pinGo ?? b.dataset.pinEdit ?? b.dataset.pinDel;
  const original = pinTarget(renderedPins, Number(row));
  const source = pinSource();
  const k = original ? pinIndex(source.list, original) : -1;
  if (row !== undefined && k < 0) {
    renderInspector();
    return true;
  }
  if ('pinGo' in b.dataset || 'pinDone' in b.dataset) {
    if ('pinGo' in b.dataset) goPin(original);
    else setGathered(b.dataset.pinDone, b.getAttribute('aria-checked') !== 'true');
  } else if ('pinEdit' in b.dataset) {
    S.pinDraft = {
      at: source.local?.[k].at ?? original.at,
      text: original.text,
      k,
      was: original.text,
      original,
      sharedId: source.sh?.id,
      destination: pinDestination(source),
    };
    renderInspector();
    $('pin-text')?.focus();
  } else if ('pinDel' in b.dataset) {
    if (!b.matches(':focus-visible')) b.blur(); // after a click, Enter would delete the note that moves up here
    savePin(source, k);
  } else if ('pinSave' in b.dataset) savePinDraft();
  else if ('pinCancel' in b.dataset) cancelPin();
  else {
    if (S.pickMode) setPickMode(null);
    S.pinPick = true;
    canvas.style.cursor = 'crosshair';
    renderInspector();
    $('inspector').querySelector('[data-pin-cancel]')?.focus();
    if (S.pinPick && narrow.matches) {
      toggle('inspector', false); // it covers the blocks to pick from; pinBlock() brings it back
      toast(t('Click a block to pin the note to.'));
    }
  }
  return true;
}

/** The numbered notes, which go to their blocks, and for whoever may edit them, a way to pin, change and remove them. */
function pinsHtml() {
  const { list, sh, edit } = pinSource();
  renderedPins = list;
  if (!list.length && !edit) return '';
  const done = gathered();
  const busy = S.busy.has('pins');
  let h = `<section class="panel" id="pins"><div class="panel-head"><h3>${t('Notes on blocks')}</h3>${busy ? `<span class="row-meta">${t('Saving…')}</span>` : ''}</div>`;
  if (list.length)
    h += `<ol class="pin-list">${list
      .map((p, k) => {
        const tick = `pin:${p.at}`;
        const n = k + 1;
        return `<li class="pin-row${k === S.pinOpen ? ' open' : ''}${done.has(tick) ? ' done' : ''}">
          <button type="button" class="pin-go" data-pin-go="${k}" aria-label="${esc(t('Note {n}: {text}', { n, text: p.text }))}"><span class="pin-n" aria-hidden="true">${n}</span><span class="pin-text">${esc(p.text)}</span></button>
          <button type="button" class="icon-btn" role="checkbox" aria-checked="${done.has(tick)}" data-pin-done="${esc(tick)}" aria-label="${t('Done: note {n}', { n })}">${ICON.check}</button>
          ${edit ? `<button type="button" class="icon-btn" data-pin-edit="${k}" aria-label="${t('Edit note {n}', { n })}" ${busy ? 'disabled' : ''}>${ICON.pencil}</button><button type="button" class="icon-btn" data-pin-del="${k}" aria-label="${t('Delete note {n}', { n })}" ${busy ? 'disabled' : ''}>${ICON.x}</button>` : ''}
        </li>`;
      })
      .join('')}</ol>`;
  if (!edit) return `${h}</section>`;
  const records = FILES?.legacyRecords(S.desc.id, lists);
  if (records?.length) {
    h += `<div class="pin-label" id="older-notes">${t('Move older notes and ticks to this build')}</div><div role="group" aria-labelledby="older-notes">`;
    for (const { key, modified, note, tick } of records) {
      const when = new Date(modified).toLocaleString(lang, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 3,
        timeZoneName: 'shortOffset',
      });
      h += `<button type="button" class="row" data-move-notes="${esc(key)}">
        <span class="row-main"><span class="row-title">${esc(note || nameOf(tick))}</span><span class="row-sub">${esc(when)}</span></span>${ICON.chevron}</button>`;
    }
    h += '</div>';
  }
  if (!sh) S.pinDraft ??= lists.heldDraft(keyOf(S.desc));
  const dr = S.pinDraft;
  if (dr)
    h += `<label class="pin-label" for="pin-text">${t(dr.k >= 0 ? 'Edit note {n}' : 'New note', { n: dr.k + 1 })}</label>
      <input id="pin-text" class="mat-filter" maxlength="200" autocomplete="off" value="${esc(dr.text)}" placeholder="${t('What builders should know about this block')}">
      <div class="btn-row" style="margin:8px 0 6px"><button class="btn primary" data-pin-save ${busy || !dr.text.trim() ? 'disabled' : ''}>${ICON.check}${t('Save note')}</button><button class="btn" data-pin-cancel>${t('Cancel')}</button></div>`;
  else if (S.pinPick)
    h += `<p class="updated" role="status" style="margin:0 0 8px">${t('Click a block to pin the note to.')}</p><div class="btn-row" style="margin:0 0 6px"><button class="btn" data-pin-cancel>${t('Cancel')}</button></div>`;
  else
    h += `<div class="btn-row" style="margin:${list.length ? 8 : 0}px 0 6px"><button class="btn" data-pin-add ${busy || list.length >= MAX_PINS ? 'disabled' : ''}>${ICON.pencil}${t('Pin a note')}</button></div>`;
  const storage = sh ? t('Everyone who can see it reads these.') : esc(FILES?.retention || t('Kept in this browser.'));
  return `${h}<p class="updated" style="margin:0 0 12px">${storage}</p></section>`;
}

const CHANGE_KINDS = [
  { label: t('Added'), color: '--ok', n: 'added' },
  { label: t('Removed'), color: '--wrong', n: 'removed' },
  { label: t('Changed'), color: '--state', n: 'changed' },
  { label: t('State changed'), color: '--accent', n: 'state' },
];
const changeKind = (x, k) => (!x.was[k] ? 0 : !x.now[k] ? 1 : x.kinds?.[k] === 'state' ? 3 : 2);
/** "minecraft:oak_stairs[facing=east]" as its name and its properties, the way the walk shows a block. */
const stateParts = (s) => [
  nameOf(s.split('[')[0]),
  s.includes('[') ? propsText({ p: s.slice(s.indexOf('[') + 1, -1) }) : '',
];

function clearChanges() {
  S.changes = null;
  changeLines.geometry.dispose();
  changeLines.geometry = new THREE.BufferGeometry();
  changeLines.visible = false;
  changeBox.visible = false;
  needsRender = true;
}

/** Asks the game what changed since the copy of this share opened before, then outlines it. */
async function showChanges() {
  const c = { key: keyOf(S.desc), busy: true, on: true, k: -1 };
  S.changes = c;
  renderInspector();
  const view = S.data;
  try {
    const { readChanges } = await import('./plan-changes.js');
    if (S.changes !== c) return;
    c.data = await readChanges(api, S.desc.id, isLive() ? '' : viewServer(), view, b64);
    if (S.data !== view || view.scope !== viewScope(S.desc)) c.stale = true;
    else if (!c.data) c.err = t('Some blocks are unknown. The plans cannot be compared.');
  } catch (err) {
    c.stale = err.status === 409;
    c.err = err.message;
  }
  if (c.stale) {
    c.data = null;
    c.err = isLive()
      ? t('The plan changed. Reopen the shared build.')
      : t('Join the server and open the updated build.');
  }
  if (S.changes !== c) return;
  c.busy = false;
  drawChanges();
  renderInspector();
  ($('change-next') || $('changes-show') || $('changes'))?.focus();
}

/** One outline per changed block, colored by kind, in one draw call. */
function drawChanges() {
  const c = S.changes;
  const x = c?.data;
  changeLines.visible = !!(c?.on && x?.at?.length);
  needsRender = true;
  syncChangeBox();
  if (!changeLines.visible) return;
  const [ox, oy, oz] = S.data.origin;
  const edge = cursor.geometry.attributes.position.array;
  const colors = CHANGE_KINDS.map((k) => new THREE.Color(cssVar(k.color)));
  const pos = new Float32Array((x.at.length / 3) * edge.length);
  const col = new Float32Array(pos.length);
  for (let k = 0; k < x.at.length / 3; k++) {
    const color = colors[changeKind(x, k)];
    for (let j = 0; j < edge.length; j += 3) {
      const o = k * edge.length + j;
      pos[o] = edge[j] + x.at[3 * k] - ox + 0.5;
      pos[o + 1] = edge[j + 1] + x.at[3 * k + 1] - oy + 0.5;
      pos[o + 2] = edge[j + 2] + x.at[3 * k + 2] - oz + 0.5;
      color.toArray(col, o);
    }
  }
  changeLines.geometry.dispose();
  changeLines.geometry = new THREE.BufferGeometry();
  changeLines.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  changeLines.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function syncChangeBox() {
  const c = S.changes;
  changeBox.visible = !!(c?.on && c.k >= 0);
  if (!changeBox.visible) return;
  const at = c.data.at;
  changeBox.position.set(...[0, 1, 2].map((a) => at[3 * c.k + a] - S.data.origin[a] + 0.5));
  changeBox.material.color.set(cssVar(CHANGE_KINDS[changeKind(c.data, c.k)].color));
}

const steppingChanges = () => !!(S.changes?.on && S.changes.data?.at?.length);

/** Next (`dir` 1) or Previous (-1) change, bottom layer first: the camera turns to it and screen readers hear it. */
function stepChange(dir) {
  const c = S.changes;
  const n = (c?.on && c.data?.at?.length / 3) || 0;
  if (!n) return;
  c.k = c.k < 0 ? (dir > 0 ? 0 : n - 1) : (c.k + dir + n) % n;
  S.pendingFit = false;
  S.focus = { key: c.key, change: true, at: c.data.at.slice(3 * c.k, 3 * c.k + 3) };
  focusBlock();
  syncChangeBox();
  renderInspector();
  say(changeText(c.k).join('. '));
}

/** The change the walk is on, line by line: position in the list, kind, what was there, what is now, where. */
function changeText(k) {
  const x = S.changes.data;
  const kind = CHANGE_KINDS[changeKind(x, k)];
  const was = x.was[k] && stateParts(x.states[x.was[k]]);
  const now = x.now[k] && stateParts(x.states[x.now[k]]);
  return [
    t('Change {n} of {total}', { n: k + 1, total: x.at.length / 3 }),
    kind.label,
    was && t('Was {block}', { block: `${was[0]} ${was[1]}`.trim() }),
    now && t('Now {block}', { block: `${now[0]} ${now[1]}`.trim() }),
    x.at.slice(3 * k, 3 * k + 3).join(', '),
  ].filter(Boolean);
}

/** The What changed panel of a share with an earlier copy saved: counts, materials, and Previous / Next through the blocks. */
function changesHtml() {
  if (S.desc?.type !== 'shared' || !S.data?.changed || EXPORT) return '';
  const c = S.changes?.key === keyOf(S.desc) ? S.changes : null;
  const x = c?.data;
  let h = `<section class="panel" id="changes" tabindex="-1"><div class="panel-head"><h3>${t('What changed')}</h3>${c?.busy ? `<span class="row-meta">${t('Comparing…')}</span>` : ''}</div>`;
  const p = (text, role = '') => `<p class="updated" ${role} style="margin:0 0 10px">${text}</p>`;
  h += c?.err
    ? p(esc(c.err), 'role="alert"')
    : p(t('Shared plan changes since your previous copy. Build progress checks the world separately.'));
  if (!x) {
    if (c?.stale && !isLive()) return `${h}</section>`;
    return `${h}<div class="btn-row" style="margin:0 0 12px"><button type="button" class="btn" id="changes-show" data-changes ${c?.busy ? 'disabled' : ''}>${c?.stale ? ICON.retry + t('Reload view') : ICON.eye + t('Show what changed')}</button></div></section>`;
  }
  const total = (x.added || 0) + (x.removed || 0) + (x.changed || 0) + (x.state || 0);
  if (x.apart)
    h += p(t("It moved and changed size, so its blocks can't be lined up. Only the materials are compared."));
  else {
    if (x.moved) h += p(t('It moved, so the two copies are lined up by their corner.'));
    h += total
      ? `<dl class="facts">${CHANGE_KINDS.filter((k) => k.n in x)
          .map(
            (k) =>
              `<dt><span class="sw" style="background:var(${k.color})"></span>${k.label}</dt><dd>${fmt.format(x[k.n])}</dd>`,
          )
          .join('')}</dl>`
      : p(t('No blocks changed.'));
    if (total && !x.at) h += p(t('Too many changes to outline one by one.'));
  }
  const mats = Object.entries(x.materials).sort(
    (a, b) => Math.abs(b[1]) - Math.abs(a[1]) || nameOf(a[0]).localeCompare(nameOf(b[0]), lang),
  );
  if (mats.length)
    h += `<h4 class="change-head">${t('Materials')}</h4><dl class="facts">${mats.map(([id, n]) => `<dt>${esc(nameOf(id))}</dt><dd>${n > 0 ? '+' : '−'}${fmt.format(Math.abs(n))}</dd>`).join('')}</dl>`;
  if (x.at?.length) {
    const lines = c.k >= 0 ? changeText(c.k) : null;
    const kind = lines && CHANGE_KINDS[changeKind(x, c.k)];
    h += `<div class="sh-field"><span>${t('Outline the changes')}</span><button type="button" class="switch" role="switch" id="changes-toggle" data-changes-toggle aria-checked="${c.on}" aria-label="${t('Outline the changes')}"></button></div>
      <div class="walk" role="group" aria-label="${t('Changes')}">
      <div class="walk-nav">
        <button type="button" class="icon-btn sm" id="change-prev" data-change-step="-1" aria-label="${t('Previous change')}" data-tip="${t('Previous change')}" data-key="${SHIFT}+N" ${c.on ? '' : 'disabled'}>${ICON.back}</button>
        <span class="walk-pos num">${lines ? lines[0] : t('{n} changes', { n: x.at.length / 3 })}</span>
        <button type="button" class="icon-btn sm" id="change-next" data-change-step="1" aria-label="${t('Next change')}" data-tip="${t('Next change')}" data-key="N" ${c.on ? '' : 'disabled'}>${ICON.chevron}</button>
      </div>${
        lines && c.on
          ? `<div class="walk-card"><div class="walk-kind"><span class="sw" style="background:var(${kind.color})"></span>${kind.label}</div>${lines
              .slice(2, -1)
              .map((l) => `<div>${esc(l)}</div>`)
              .join('')}<div class="walk-at num">${lines.at(-1)}</div></div>`
          : ''
      }</div>`;
  }
  return `${h}</section>`;
}
function placeFarmTags() {
  if (!farmTags.length) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  for (const { el, p, hot } of farmTags) {
    tagAt.copy(p).project(camera);
    el.hidden = tagAt.z > 1 || Math.abs(tagAt.x) > 1 || Math.abs(tagAt.y) > 1;
    // Grows from its bottom edge, so it stays over its block
    el.style.transform = `translate(${((tagAt.x + 1) / 2) * w}px, ${((1 - tagAt.y) / 2) * h}px) translate(-50%, -100%)${hot ? ' scale(1.15)' : ''}`;
  }
}
function clearFarmMarks() {
  for (const m of farmMarks.children) {
    m.geometry.dispose();
    m.material.dispose();
  }
  farmMarks.clear();
  farmTagLayer.replaceChildren();
  farmTags = [];
}
// One box's edges; the candidates while picking share one object, since a storage build can have thousands of hoppers.
const EDGES = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)).attributes.position.array;

function renderFarmMarks() {
  if (!FARM_TEST) return;
  clearFarmMarks();
  needsRender = true;
  const d = S.data;
  if (!d || S.desc?.type !== 'file') return;
  const local = (at, dy) => {
    const [x, y, z] = at.split(',').map(Number);
    return new THREE.Vector3(x - d.origin[0] + 0.5, y - d.origin[1] + dy, z - d.origin[2] + 0.5);
  };
  // The marks take the colours of the badges, from the theme
  const css = getComputedStyle(document.documentElement);
  const color = (token) => new THREE.Color(css.getPropertyValue(token).trim());
  const mark = (at, w, hgt, kind, label) => {
    const c = color(`--farm-${kind}`);
    const box = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(w, hgt, w)),
      new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    box.position.copy(local(at, hgt / 2));
    farmMarks.add(box);
    const hot = S.farmHot === at;
    if (hot) {
      const fill = new THREE.Mesh(
        new THREE.BoxGeometry(w, hgt, w),
        new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.3 }),
      );
      fill.position.copy(box.position);
      farmMarks.add(fill);
    }
    const el = document.createElement('div');
    el.className = 'farm-tag';
    el.dataset.kind = kind;
    el.innerHTML = label;
    el.classList.toggle('compact', el.childNodes.length === 1 && el.firstChild.nodeType === 1); // just its number badge
    if (hot) el.style.zIndex = '1'; // over its neighbours' labels
    farmTagLayer.append(el);
    farmTags.push({ el, p: local(at, hgt + 0.1), hot });
  };
  // With many picks the labels shrink to their numbers, apart from the one being pointed at
  const many = S.farmFlip.size + S.farmFeed.size > 6;
  const num = (n, text, at) => `<span class="farm-badge">${n}</span>${many && S.farmHot !== at ? '' : esc(text)}`;
  const candidates = (list, picked) => {
    const free = list.filter(([at]) => !picked.has(at));
    if (!free.length) return;
    const pos = new Float32Array(free.length * EDGES.length);
    free.forEach(([at], i) => {
      const o = local(at, 0.5);
      for (let k = 0; k < EDGES.length; k += 3) {
        pos[i * EDGES.length + k] = EDGES[k] + o.x;
        pos[i * EDGES.length + k + 1] = EDGES[k + 1] + o.y;
        pos[i * EDGES.length + k + 2] = EDGES[k + 2] + o.z;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    farmMarks.add(
      new THREE.LineSegments(
        g,
        new THREE.LineBasicMaterial({ color: color('--farm-off'), depthTest: false, transparent: true, opacity: 0.4 }),
      ),
    );
  };
  if (S.farmAfk) mark(S.farmAfk, 0.6, 1.8, 'afk', esc(t('AFK spot'))); // a player's size
  if (S.farmAfkBlocked) mark(S.farmAfkBlocked.at, 1.04, 1.04, 'blocked', esc(S.farmAfkBlocked.block));
  for (const [i, [at, n]] of farmPicked(d, farmTriggers, S.farmFlip).entries())
    mark(at, 1.04, 1.04, 'flip', num(i + 1, nameOf(n), at));
  for (const [i, [at]] of farmPicked(d, farmContainers, S.farmFeed).entries())
    mark(at, 1.04, 1.04, 'feed', num(i + 1, nameOf(S.farmFeed.get(at)), at));
  if (S.pickMode === 'flip') candidates(farmTriggers(d), S.farmFlip);
  if (S.pickMode === 'feed') candidates(farmContainers(d), S.farmFeed);
}

function farmClick(hit) {
  const d = S.data;
  const at = worldPoint([hit.x, hit.y, hit.z]);
  const block = blockAtWorld(d, at);
  const clicked = nameOf(block.n);
  const refuse = t("{block} can't be picked here.", { block: clicked });
  S.farmRefused = '';
  if (S.pickMode === 'afk') {
    // Standing on top of the clicked block, with room for a player's feet and head.
    const feet = [at[0], at[1] + 1, at[2]];
    if (!block.collides) {
      S.farmRefused = t("There's nothing to stand on at the {block}.", { block: clicked });
      S.farmAfkBlocked = null;
      renderFarmMarks();
      renderInspector();
      return;
    }
    const blocked = [feet, [at[0], at[1] + 2, at[2]]].find((p) => blockAtWorld(d, p)?.collides);
    S.farmAfkBlocked = blocked && { block: nameOf(blockAtWorld(d, blocked).n), at: blocked.join(',') };
    if (!blocked) {
      S.farmAfk = feet.join(',');
      S.farmAfkOn = clicked;
      return setPickMode(null);
    }
  } else if (S.pickMode === 'feed') {
    const key = at.join(',');
    if (!farmContainers(d).some(([k]) => k === key))
      S.farmRefused = /^minecraft:(furnace|smoker|blast_furnace)$/.test(block.n)
        ? t('Furnaces fill from the hoppers above and behind them. Pick the chest or hopper that feeds those.')
        : refuse;
    else if (S.farmFeed.has(key)) S.farmFeed.delete(key);
    // Usually one holds what to smelt and the next the fuel
    else
      S.farmFeed.set(
        key,
        [...S.farmFeed.values()].includes('minecraft:raw_iron') ? 'minecraft:coal' : 'minecraft:raw_iron',
      );
  } else {
    const key = at.join(',');
    if (!farmTriggers(d).some(([k]) => k === key)) S.farmRefused = refuse;
    else if (S.farmFlip.has(key)) S.farmFlip.delete(key);
    else S.farmFlip.add(key);
  }
  renderFarmMarks();
  renderInspector();
}

let zones = null;
function zoneShare() {
  if (!S.api?.zoneSession || !S.api.me?.uuid) return null;
  const sh = liveShare();
  return Array.isArray(sh?.zones) && typeof sh.zoneRevision === 'string' ? sh : null;
}

function zonePost(base, fields) {
  return api('api/zones', {
    method: 'POST',
    body: JSON.stringify({ ...base, ...fields }),
    signal: AbortSignal.timeout(10000),
  });
}

function clearZoneTarget(state, target) {
  if (target) zonePost(state.base, { action: 'clear', ...target }).catch(() => {});
}

function syncZones() {
  const sh = zoneShare();
  const base = sh && { session: S.api.zoneSession, id: sh.id, updated: sh.updated, revision: sh.zoneRevision };
  const key =
    sh && JSON.stringify([base.session, sh.id, sh.updated, sh.manage, sh.dim, sh.origin, S.api.me.uuid, S.data.scope]);
  const old = zones;
  if (key === (old?.key ?? null)) {
    if (!old) return false;
    const changed = old.base.revision !== base.revision;
    if (refreshZones(old, sh)) return changed;
  }
  zones = sh && { key, base, others: false };
  clearZoneTarget(old, old?.active);
  clearZoneTarget(old, old?.pending);
  if (old?.focus) {
    if (old.scope === S.data?.scope) restoreZoneView(old);
    S.walk = null;
    syncWalkBox();
    remesh();
  }
  if (old?.draft) {
    S.measure = [];
    if (S.pickMode === 'measure') setPickMode(null);
    if (sh) toast(t('The shared zone changed. Refresh and try again.'), '', { error: true });
  }
  renderMeasure();
  return true;
}

function measuredCorners(sh) {
  return S.measure.flatMap((at) => at.map((v, i) => v - sh.origin[i]));
}

function drawZone() {
  const sh = zoneShare();
  const local = sh && (zones?.draft ? zoneBounds(zones.draft.values, sh.size) : zones?.focus);
  if (boxLines) boxLines.visible = !local;
  zoneBox.visible = !!local;
  if (local) {
    const { min, max } = sceneBounds(local, sh, S.data);
    zoneBox.position.set(...min.map((v, i) => (v + max[i] + 1) / 2));
    zoneBox.scale.set(...min.map((v, i) => max[i] - v + 1));
  }
  needsRender = true;
}

function countZone(shortfalls) {
  if (!zones?.focus) return;
  zones.report = S.status ? zoneReport(S.data, S.status, shortfalls, zones.bounds) : null;
}

function restoreZoneView(state) {
  Object.assign(S, state.previous);
  S.pendingFit = true;
  renderLayers();
}

function focusZone(sh, zone, located) {
  if (zone) {
    const { layerMode, layerY, layerChosen, filter, iso, step, jump } = S;
    zones.previous = { layerMode, layerY, layerChosen, filter, iso, step, jump };
    zones.scope = S.data.scope;
    if (S.pickMode) setPickMode(null);
  }
  const bounds = zone && sceneBounds(zone, sh, S.data);
  Object.assign(zones, { focus: zone, bounds, located, report: null, order: null });
  countZone(S.status && S.shortfalls ? stateShortfalls(S.status, b64(S.shortfalls)) : null);
  S.walk = null;
  syncWalkBox();
  drawZone();
  if (zone) {
    Object.assign(S, {
      pendingFit: true,
      iso: -1,
      filter: 'all',
      layerMode: 'all',
      layerChosen: false,
      layerY: zoneTop(S.data, bounds, -1),
      jump: false,
    });
    renderLayers();
  } else restoreZoneView(zones);
  visibilityChanged();
}

function startZone(sh, zone) {
  if (!sh.manage || !zones || zones.busy || syncZones() || (!zone && sh.zones.length >= 32)) return;
  const values = zone ? [...zone.min, ...zone.max] : measuredCorners(sh);
  const names = crewOptions(sh, S.api, zone?.id);
  zones.draft = {
    original: zone,
    id: zone?.id,
    name: zone?.name || '',
    crew: new Map(zone?.crew.map((id) => [id, names.get(id) || id])),
    values,
  };
  if (zones.focus) {
    clearZoneTarget(zones, zones.active);
    zones.active = null;
    focusZone(sh, null);
  }
  if (zone) S.measure = [];
  setPickMode(values.length === 6 ? null : 'measure');
  setTab('details');
  toggle('inspector', true);
  $('zones')?.scrollIntoView({ block: 'nearest' });
  if (values.length === 6) $('zone-name')?.focus();
  else if (narrow.matches) toggle('inspector', false);
}

async function changeZone(fields, zone) {
  const state = zones;
  if (state.busy) return;
  const base = state.base;
  state.busy = true;
  state.locating = zone;
  // A replay in any window supersedes the previous activation, even on the same zone.
  const pending = zone && { zoneId: zone.id, focusId: crypto.randomUUID() };
  state.pending = pending;
  renderInspector();
  try {
    const result = await zonePost(
      base,
      fields.action === 'clear' ? { ...fields, ...state.active } : { ...fields, ...pending },
    );
    const current = zoneShare();
    if (zones !== state || !current) {
      clearZoneTarget(state, pending);
      return;
    }
    if (fields.action === 'locate' || fields.action === 'clear') {
      state.active = pending;
      if (zone && state.focus) state.located = result.located;
      else focusZone(current, zone && current.zones.find((z) => z.id === zone.id), result.located);
    } else {
      state.draft = null;
      setPickMode(null);
      // A poll may already have observed this edit or a later one. Never roll it back.
      if (base === state.base) {
        current.zones = result.zones;
        current.zoneRevision = result.zoneRevision;
        syncZones();
      }
      if (zones && fields.zone && !fields.zone.crew.includes(S.api.me.uuid)) zones.others = true;
    }
  } catch (err) {
    clearZoneTarget(state, pending);
    if (zones === state)
      toast(
        t(
          base !== state.base && state.draft
            ? 'The shared zone changed. Refresh and try again.'
            : 'Check your connection and zone access, then try again.',
        ),
        err.message,
        { error: true },
      );
  } finally {
    state.busy = false;
    state.pending = state.locating = null;
    renderInspector();
  }
}

function cancelZone() {
  zones.draft = null;
  setPickMode(null);
}

function zoneClick(button) {
  const sh = zoneShare();
  if (!sh || !zones || zones.busy || syncZones()) return;
  const zone = sh.zones.find((z) => z.id === button.dataset.zone);
  if (zone) return changeZone({ action: 'locate' }, zone);
  const focus = zones.focus;
  switch (button.id) {
    case 'zone-clear':
      return changeZone({ action: 'clear' }, null);
    case 'zone-locate':
      return changeZone({ action: 'locate' }, focus);
    case 'zone-edit':
      return startZone(sh, focus);
    case 'zone-new':
      return startZone(sh);
    case 'zone-cancel':
      return cancelZone();
    case 'zone-pick':
      S.measure = [];
      if (narrow.matches) toggle('inspector', false);
      return setPickMode('measure');
    case 'zone-save': {
      const payload = zonePayload(sh, S.api, zones.draft);
      if (payload) return changeZone({ action: 'save', zone: payload });
      break;
    }
    case 'zone-copy':
      Object.assign(zones.draft, { id: undefined, original: undefined, conflict: false });
      return renderInspector();
    case 'zone-delete':
      if (zones.draft.conflict) return;
      if (zones.draft.confirm) return changeZone({ action: 'delete', zoneId: zones.draft.id });
      zones.draft.confirm = true;
      renderInspector();
  }
}

function zoneNameError(name) {
  return name && !zoneName(name) ? t('Use 1–48 characters. Remove tabs and line breaks.') : '';
}

function zoneInput(el) {
  const sh = zoneShare();
  if (!zones || !sh || zones.busy) return;
  if (el.id === 'zone-others') {
    zones.others = el.checked;
    return renderInspector();
  }
  const draft = zones.draft;
  if (!draft) return;
  if (el.id === 'zone-name') {
    draft.name = el.value;
    const error = zoneNameError(draft.name);
    el.setAttribute('aria-invalid', String(!!error));
    const message = $('zone-name-error');
    if (message.textContent !== error) message.textContent = error;
  }
  if (el.dataset.crew) {
    if (el.checked)
      draft.crew.set(el.dataset.crew, crewOptions(sh, S.api, draft.id).get(el.dataset.crew) || el.dataset.crew);
    else draft.crew.delete(el.dataset.crew);
    return renderInspector();
  }
  if (el.dataset.zoneAxis) {
    if (S.pickMode === 'measure') {
      S.measure = [];
      renderMeasure();
    }
    draft.values[+el.dataset.zoneAxis] = el.valueAsNumber;
    drawZone();
  }
  if ($('zone-save')) $('zone-save').disabled = !zonePayload(sh, S.api, zones.draft);
}

function zonesHtml(sh) {
  if (!sh || !zones || (!sh.manage && !sh.zones.length)) return '';
  const { draft, focus, busy, others, report } = zones;
  const off = busy ? 'disabled' : '';
  const button = (id, label, primary = false, disabled = false) =>
    `<button type="button" class="btn sm ${primary ? 'primary' : ''}" id="zone-${id}" ${disabled ? 'disabled' : off}>${label}</button>`;
  const add = sh.manage && !draft && !focus && sh.zones.length < 32;
  const names = (draft || focus) && crewOptions(sh, S.api, draft?.id ?? focus?.id);
  let h = `<section class="panel" id="zones"><div class="panel-head"><h3>${t('Construction zones')}</h3>${add ? button('new', t('New zone')) : ''}</div>`;
  if (draft) {
    const error = zoneNameError(draft.name);
    for (const [id, name] of draft.crew) if (!names.has(id)) names.set(id, `${name} · ${t('Offline')}`);
    const coords = [t('From'), t('To')]
      .map(
        (label, row) =>
          `<div class="zone-coords"><span>${label}</span>${sh.size
            .map((size, i) => {
              const k = row * 3 + i;
              return `<input type="number" class="mat-filter" data-zone-axis="${k}" min="0" max="${size - 1}" value="${Number.isInteger(draft.values[k]) ? draft.values[k] : ''}" placeholder="${'XYZ'[i]}" aria-label="${label} ${'XYZ'[i]}" ${off}>`;
            })
            .join('')}</div>`,
      )
      .join('');
    h += `<p class="updated">${t('Pick opposite corners in the view or enter local X, Y, Z. Both ends count.')}</p>
      ${coords}<div class="btn-row">${button('pick', ICON.ruler + t('Measure'))}</div>
      <input class="mat-filter" id="zone-name" maxlength="48" placeholder="${t('Zone name')}" aria-label="${t('Zone name')}" aria-invalid="${!!error}" aria-describedby="zone-name-error" value="${esc(draft.name)}" ${off}>
      <div class="updated warn-text" id="zone-name-error" role="alert">${error}</div>
      <div class="updated">${t('Assign 1–16 players with access')}</div>
      <div class="zone-list">${[...names].map(([id, name]) => `<label class="mat-hide"><input type="checkbox" data-crew="${esc(id)}" ${draft.crew.has(id) ? 'checked' : ''} ${off}>${esc(name)}</label>`).join('')}</div>
      ${draft.conflict ? `<p class="updated" role="alert">${t('This zone changed. Keep your draft as a new zone or cancel.')}</p>` : ''}
      <div class="btn-row">${draft.conflict ? button('copy', t('New zone'), true, sh.zones.length >= 32) : button('save', t('Save zone'), true, !zonePayload(sh, S.api, zones.draft))}${button('cancel', t('Cancel'))}
        ${draft.id && !draft.conflict ? button('delete', t(draft.confirm ? 'Confirm deletion' : 'Remove')) : ''}</div>`;
  } else if (focus) {
    const coords = [focus.min, focus.max].map((at) => at.map((v, i) => v + sh.origin[i]).join(', ')).join(' → ');
    h += `<div class="panel-head"><strong>${esc(focus.name)}</strong>${button('clear', t('Whole build'))}</div>
      <div class="updated">${focus.crew.map((id) => esc(names.get(id) || S.api.player)).join(', ') || t('Unassigned')} · ${spanText(blockSpan(focus.min, focus.max).size)}</div>
      <div class="updated">${t('Local coordinates')} · ${focus.min.join(', ')} → ${focus.max.join(', ')}</div>
      <div class="updated">${t('World coordinates')} · ${esc(dimName(sh.dim))}<br>${coords}</div>
      <div class="btn-row">${button('locate', t('Locate in Minecraft'))}${sh.manage ? button('edit', ICON.pencil + t('Edit zone')) : ''}</div>
      ${zones.located === false ? `<p class="updated">${t('Show the HUD, move near the zone in this dimension, then locate again.')}</p>` : ''}`;
    if (report) {
      h += `<div class="panel-head"><h3>${t('Remaining materials')}</h3></div><div id="zone-materials" class="zone-list">${
        report.remaining
          .map(([mid, left]) => {
            const m = S.data.mats[mid];
            return `<div class="mat"><img alt="" src="${matIcon(m)}"><span class="m-name">${esc(m.name)}</span><b class="num">${fmt.format(left)}</b></div>`;
          })
          .join('') || t('None')
      }</div>`;
    }
  } else {
    const mine = (z) => z.crew.includes(S.api.me.uuid);
    const rows = sh.zones.filter((z) => mine(z) || (sh.manage && others));
    h += `<div class="zone-list">${rows.map((z) => `<button type="button" class="btn zone-row ${mine(z) ? 'primary' : ''}" data-zone="${esc(z.id)}" data-tip="${t('Locate in Minecraft')}" ${off}><span>${esc(mine(z) ? t('My area · {name}', { name: z.name }) : z.name)}</span>${ICON.selection}</button>`).join('')}</div>`;
    if (sh.manage && sh.zones.some((z) => !mine(z)))
      h += `<label class="mat-hide"><input type="checkbox" id="zone-others" ${others ? 'checked' : ''} ${off}>${t('Show other crews')}</label>`;
  }
  return `${h}</section>`;
}

function setPickMode(mode) {
  const wasShaded = shaderWanted();
  S.pinPick = false;
  S.pickMode = mode;
  canvas.style.cursor = mode ? 'crosshair' : '';
  S.farmAfkBlocked = null;
  S.farmRefused = '';
  if (wasShaded !== shaderWanted()) remesh();
  if (SH.settings.enabled) syncShaderView();
  pickQueued = true;
  renderMeasure();
  renderFarmMarks();
  renderInspector();
}

function toggleMeasure() {
  if (!S.data) return;
  if (narrow.matches && S.pickMode !== 'measure') {
    toggle('sidebar', false);
    toggle('inspector', false);
  }
  setPickMode(S.pickMode === 'measure' ? null : 'measure');
}

function pickCell(hit, shift) {
  return S.pickMode === 'measure' && shift && hit.front ? hit.front : [hit.x, hit.y, hit.z];
}

const worldPoint = (at) => at.map((v, i) => v + S.data.origin[i]);

function measureClick(at) {
  if (S.measure.length === 2) S.measure = [];
  S.measure.push(at);
  if (zones?.draft && !zones.busy && zoneShare()) {
    zones.draft.values = measuredCorners(zoneShare());
    renderInspector();
    if (S.measure.length === 2) {
      if (narrow.matches) toggle('inspector', true);
      $('zone-name')?.focus();
    }
  }
  renderMeasure();
  say([...$('measure-result').children].map((el) => el.textContent).join('. '));
  pickQueued = true;
}

function drawMeasure(hover) {
  const [from, to = hover] = S.measure;
  measureEnds.forEach((box, i) => {
    const at = i ? to : from;
    box.visible = !!at;
    if (at) box.position.set(...at.map((v, a) => v - S.data.origin[a] + 0.5));
  });
  measureLine.visible = !!to;
  if (to) measureLine.geometry.setFromPoints(measureEnds.map((box) => box.position));
  needsRender = true;
}

const spanText = (size) => size.map((v) => fmt.format(v)).join(' × ');

function renderMeasure() {
  const on = S.pickMode === 'measure';
  if (!on && !studio) S.measure = [];
  $('act-measure').setAttribute('aria-pressed', String(on));
  drawMeasure();
  drawZone();
  const card = $('measure-card');
  card.hidden = !on;
  if (!on) return;
  const [from, to] = S.measure;
  let result;
  if (to) {
    const { size, delta } = blockSpan(from, to);
    const offset = delta.map((v, i) => `d${'xyz'[i]} ${v > 0 ? '+' : ''}${fmt.format(v)}`).join(' · ');
    result = `<div class="measure-size num">${spanText(size)}</div><div class="measure-note">${t('Blocks, counting both ends')}</div><div class="num">${offset}</div>`;
  } else {
    result = `<div class="measure-note">${from ? t('Click a second block.') : t('Click a block to measure from. Shift-click picks the space in front of it.')}</div>`;
  }
  const row = (label, at) =>
    `<div class="measure-end"><span>${label}</span> <span class="num">${at.join(', ')}</span>${navigator.clipboard ? `<button type="button" class="icon-btn sm" data-copy-at="${at.join(' ')}" aria-label="${t('Copy coordinates')}" data-tip="${t('Copy coordinates')}">${ICON.copy}</button>` : ''}</div>`;
  $('measure-result').innerHTML =
    `<div class="hc-title">${ICON.ruler}${t('Measure')}<button type="button" class="icon-btn sm" id="measure-close" aria-label="${t('Stop measuring')}" data-tip="${t('Stop measuring')}" data-key="Esc">${ICON.x}</button></div>
    ${result}${from ? row(t('From'), from) : ''}${to ? row(t('To'), to) : ''}${to && zoneShare()?.manage && !zones?.draft && !zones?.focus && zoneShare().zones.length < 32 ? `<button id="measure-zone" type="button" class="btn sm primary">${t('New zone')}</button>` : ''}`;
}
$('measure-card').addEventListener('click', (e) => {
  if (e.target.closest('#measure-zone') && zoneShare()?.manage) return startZone(zoneShare());
  if (e.target.closest('#measure-close')) return setPickMode(null);
  const b = e.target.closest('[data-copy-at]');
  if (b) copyToast(b, b.dataset.copyAt);
});
$('act-measure').addEventListener('click', toggleMeasure);

let farmTimer;
async function pollFarm() {
  clearTimeout(farmTimer);
  try {
    S.farm = await api('api/farm');
  } catch {
    return; // only the Litescape app runs farm tests
  }
  if (!pressing()) renderInspector();
  farmTimer = setTimeout(pollFarm, farmLive(S.farm) ? 500 : 3000);
}

async function farmRun() {
  if (!canRunFarm()) return;
  const data = S.data;
  const q = new URLSearchParams({
    id: S.desc.id,
    modified: data.modified,
    revision: data.revision,
    ticks: S.farmTicks,
    dim: S.farmDim,
    biome: S.farmBiome,
    flip: farmPicked(data, farmTriggers, S.farmFlip)
      .map(([at]) => at)
      .join(';'),
    feed: farmPicked(data, farmContainers, S.farmFeed)
      .map(([at]) => `${at},${S.farmFeed.get(at)}`)
      .join(';'),
  });
  if (S.farmAfk) q.set('afk', S.farmAfk);
  if (S.farmAgree) q.set('agree', '1');
  data.farmError = '';
  setPickMode(null);
  try {
    S.farm = await api(`api/farm?${q}`, { method: 'POST' });
  } catch (err) {
    data.farmError = err.message;
  }
  renderInspector();
  pollFarm();
}

async function farmStop() {
  const data = S.data;
  try {
    S.farm = await api('api/farm/stop', { method: 'POST' });
  } catch (err) {
    data.farmError = err.message;
  }
  renderInspector();
}

function toggleSpawn() {
  if (!lightFits()) return;
  S.spawn = !S.spawn;
  visibilityChanged();
}

async function recapture(id, margin = S.margin.get(id) ?? findShared(id)?.margin ?? 0) {
  const key = `cap:${id}`;
  if (S.busy.has(key)) return;
  S.busy.add(key);
  renderInspector();
  try {
    await api(`api/capture?id=${encodeURIComponent(id)}&margin=${margin}`, { method: 'POST' });
    S.margin.delete(id);
    toast(
      t(margin ? 'Surroundings captured' : 'Surroundings removed'),
      t('Everyone who can see it gets the new version.'),
    );
  } catch (err) {
    toast(t("Couldn't capture surroundings"), err.message, { error: true });
  } finally {
    S.busy.delete(key);
    renderInspector();
  }
}

/** A player's face, cropped from their skin; the initial shows until it loads, or if it can't. */
const hueOf = (uuid) => [...uuid].reduce((x, ch) => (x * 31 + ch.charCodeAt(0)) % 360, 7);
function avatar(uuid, name) {
  const skin = skinUrl(uuid);
  return `<span class="avatar" style="--h:${hueOf(uuid)}" aria-hidden="true">${esc((name || '?')[0].toUpperCase())}${skin && `<i style="--skin:url('${skin}')"></i>`}</span>`;
}

const ACCESS = [
  [
    'everyone',
    ICON.globe,
    t('Everyone on this server'),
    t('Anyone with the mod gets a request to add it to their list.'),
  ],
  ['players', ICON.people, t('Only people you choose'), t('Pick the players who can see it.')],
  ['private', ICON.lock, t('Only you'), t('Hidden from everyone else.')],
];

/** Who can see a schematic you manage. Changes apply right away, like the rest of the page. */
function accessHtml(sh) {
  const cur = accessOf(sh);
  let h = `<section class="panel" id="access" data-id="${esc(sh.id)}"><div class="panel-head"><h3 id="access-label">${t('Access')}</h3>${S.access?.id === sh.id ? `<span class="row-meta">${t('Saving…')}</span>` : ''}</div>
    <div class="access-opts" role="radiogroup" aria-labelledby="access-label">`;
  for (const [k, icon, title, sub] of ACCESS)
    h += `<label class="access-opt"><input type="radio" name="access" value="${k}" ${cur.access === k ? 'checked' : ''}><span class="row-icon">${icon}</span><span class="row-main"><span class="row-title">${title}</span><span class="row-sub">${sub}</span></span><span class="access-check">${ICON.check}</span></label>`;
  h += '</div>';
  if (cur.access === 'players') {
    const people = Object.entries(cur.players);
    h += `<div class="people">${people
      .map(
        ([uuid, name]) =>
          `<div class="person">${avatar(uuid, name)}<span class="c-name">${esc(name)}</span><button type="button" class="icon-btn sm" data-remove-player="${esc(uuid)}" aria-label="${t('Remove {name}', { name: esc(name) })}" data-tip="${t('Remove')}">${ICON.x}</button></div>`,
      )
      .join('')}</div>`;
    const picks = candidates(sh, cur.players);
    S.accessSel = Math.min(S.accessSel, Math.max(0, picks.length - 1));
    const q = S.accessQuery.trim();
    h += `<div class="person-add">
      <input id="access-add" class="mat-filter" placeholder="${t(people.length ? 'Add another player' : 'Add a player by name')}" value="${esc(S.accessQuery)}" autocomplete="off" spellcheck="false"
        role="combobox" aria-autocomplete="list" aria-controls="access-sugg" aria-expanded="${S.accessOpen}" aria-activedescendant="${picks.length ? `sugg-${S.accessSel}` : ''}">
      <div class="sugg" id="access-sugg" role="listbox" aria-label="${t('Players')}">${
        picks
          .map(
            (p, i) =>
              `<button type="button" tabindex="-1" class="pal-item" role="option" id="sugg-${i}" data-add-player="${i}" aria-selected="${i === S.accessSel}">${avatar(p.uuid, p.name)}<span class="row-main"><span class="row-title">${esc(p.name)}</span><span class="row-sub">${p.why}</span></span></button>`,
          )
          .join('') ||
        `<div class="pal-empty">${q ? t('Nobody online or among the builders is called “{name}”.', { name: esc(q) }) : t('Nobody else is online.')} ${t("Players can be added while they're online or once they've helped build.")}</div>`
      }</div></div>`;
  }
  return `${h}<p class="updated" style="margin:8px 0 12px">${t('Operators can always see shared schematics.')}</p></section>`;
}

/** Players who can be added: those online now, then people who helped build it. */
function candidates(sh, players) {
  const all = new Map();
  for (const p of S.api.online || []) all.set(p.uuid, { ...p, why: t('Online now') });
  for (const [uuid, c] of Object.entries(sh.contributors || {}))
    if (!all.has(uuid)) all.set(uuid, { uuid, name: c.name, why: t('Helped build') });
  all.delete(sh.owner);
  for (const uuid of Object.keys(players)) all.delete(uuid);
  const q = S.accessQuery.trim().toLowerCase();
  return [...all.values()].filter((p) => !q || p.name.toLowerCase().includes(q));
}

async function setAccess(id, access, players) {
  S.access = { id, access, players };
  renderInspector();
  renderNav();
  try {
    await api('api/access', { method: 'POST', body: JSON.stringify({ id, access, players }) });
  } catch (err) {
    S.access = null;
    toast(t("Couldn't change who can see it"), err.message, { error: true });
    renderInspector();
    renderNav();
  }
}
function accessTarget() {
  const id = $('access')?.dataset.id;
  const sh = id && findShared(id);
  return sh ? { id, ...accessOf(sh), sh } : null;
}
function addPlayer(i) {
  const t = accessTarget();
  const p = t && candidates(t.sh, t.players)[i];
  if (!p) return;
  S.accessQuery = '';
  S.accessSel = 0;
  setAccess(t.id, 'players', { ...t.players, [p.uuid]: p.name });
}

/** The heads in the view as a list, and on a shared build the switch that shows others where you are in it. */
function hereHtml(sh) {
  const a = S.api;
  const can = sh && isLive() && a?.terrain?.positions !== undefined; // a server from before this feature can't show anyone
  if (!heads.list.length && !can) return '';
  let h = `<section class="panel"><div class="panel-head"><h3>${t('Here now')}</h3></div>`;
  h += heads.list.length
    ? `<div class="people">${heads.list.map((p) => `<div class="person">${avatar(p.uuid, p.name)}<span class="c-name">${esc(p.name)}${p.you ? `<span class="you">${t('you')}</span>` : ''}</span></div>`).join('')}</div>`
    : `<p class="updated" style="margin:0 0 8px">${t('Nobody who shows where they are is in this build right now.')}</p>`;
  if (can && !readOnly) {
    const label = t('Show others where I am in this build');
    const off = !a.terrain.positions && !sh.showMe;
    h += `<div class="sh-field"><span>${label}</span><button type="button" class="switch" role="switch" data-where="${esc(sh.id)}" aria-checked="${!!sh.showMe}" aria-label="${label}" ${off || S.busy.has(`where:${sh.id}`) ? 'disabled' : ''}></button></div>
      <p class="updated" style="margin:0 0 12px">${!a.terrain.positions ? t("This server doesn't let you show where you are.") : t("Everyone who can see this build sees your head while you're inside it. Off by default.")}</p>`;
  }
  return `${h}</section>`;
}

async function setWhere(id, on) {
  S.busy.add(`where:${id}`);
  renderInspector();
  try {
    await api(`api/where?id=${encodeURIComponent(id)}&on=${on}`, { method: 'POST' });
    S.api = await api('api/state'); // the server pushed the list before it replied
    onState();
  } catch (err) {
    toast(t("Couldn't change whether others see where you are"), err.message, { error: true });
  } finally {
    S.busy.delete(`where:${id}`);
    renderInspector();
  }
}

/** Who placed blocks of a shared schematic. The server counts placed blocks that match it, from when it was shared. */
function contributorsHtml(sh, me) {
  const list = Object.entries(sh.contributors || {})
    .map(([uuid, c]) => ({ uuid, ...c }))
    .sort((x, y) => y.placed - x.placed);
  const total = list.reduce((n, c) => n + c.placed, 0);
  let h = `<section class="panel"><div class="panel-head"><h3>${t('Contributors')}</h3>${total ? `<span class="row-meta num">${t('{n} placed', { n: total })}</span>` : ''}</div>`;
  if (!list.length)
    return `${h}<p class="updated" style="margin:0 0 12px">${t('Nobody has placed a block of it yet. Blocks placed by hand count from the moment it was shared.')}</p></section>`;
  h += '<div class="contribs">';
  for (const c of list) {
    const pct = (100 * c.placed) / total;
    h += `<div class="contrib">${avatar(c.uuid, c.name)}
      <span class="c-main"><span class="c-name">${esc(c.name)}${c.name === me ? `<span class="you">${t('you')}</span>` : ''}</span><span class="c-sub">${t('Active {when}', { when: ago(c.last) })}</span></span>
      <span class="c-count"><b class="num">${fmt.format(c.placed)}</b><span class="c-pct num">${pct < 1 ? '<1' : Math.round(pct)}%</span></span>
      <span class="c-bar"><i style="width:${pct.toFixed(1)}%"></i></span></div>`;
  }
  return `${h}</div><p class="updated" style="margin:0 0 12px">${t('Counts blocks placed by hand that match the schematic.')}</p></section>`;
}

function ago(when) {
  const s = Math.max(0, (Date.now() - when) / 1000);
  if (s < 60) return t('just now');
  if (s < 3600) return t('{n} min ago', { n: Math.floor(s / 60) });
  if (s < 86400) return t('{n} h ago', { n: Math.floor(s / 3600) });
  return new Date(when).toLocaleDateString(lang, { month: 'short', day: 'numeric' });
}

const hideItemsHtml = (n) =>
  n
    ? `<label class="mat-hide" data-tip="${t('Entity items and what containers hold')}"><input type="checkbox" id="mat-items" ${S.hideItems ? 'checked' : ''}>${t('Hide items')}</label>`
    : '';

let fetchingNames = false;
let nameError = '';
const nameCode = MC_LOCALE[lang];

function nameAction(data, settings = false) {
  if (!data.needLanguage) return '';
  const title = t('Missing block names · {language}', { language: LANGS[lang] });
  const get = t('Download from Mojang');
  const button = data.needLanguage.version
    ? `<button type="button" class="link" data-get-names ${fetchingNames ? 'disabled' : ''}>${fetchingNames ? t('Downloading…') : get}</button>`
    : settings
      ? `<a class="link" target="_blank" rel="noopener noreferrer" href="${officialLink(nameCode)}">${get} (${lang === 'en' ? 'client.jar · 42 MB' : `${nameCode}.json`})</a> · <button type="button" class="link" id="pick-names">${t('Choose file…')}</button>`
      : `<button type="button" class="link" id="name-settings">${t('Settings')}</button>`;
  return `<span class="set-note">${title} · ${button}${nameError ? `<br><span role="alert">${nameError}</span>` : ''}</span>`;
}

function nameHelp(data) {
  const help = $('names-help');
  help.hidden = !data.missingNames;
  if (help.hidden) return help.replaceChildren();
  help.textContent = t('Block names are missing in this language. Names beside IDs use English or words from the ID.');
  if (data.needLanguage) {
    help.insertAdjacentHTML('beforeend', `<br>${nameAction(data, true)}`);
  } else if (labels.missingVersion) {
    help.textContent +=
      ' ' +
      t('Launch Minecraft Java Edition {version} once with the official launcher, then reopen Desktop.', {
        version: labels.missingVersion,
      });
  }
}

$('names-help').addEventListener('click', (event) => {
  if (event.target.closest('[data-get-names]')) return getNames();
  if (!event.target.closest('#pick-names')) return;
  const input = document.createElement('input');
  input.type = 'file';
  input.onchange = () => input.files[0] && getNames(input.files[0]);
  input.click();
});

async function getNames(file) {
  const source = S.data?.needLanguage;
  if (!source || fetchingNames) return;
  nameError = '';
  fetchingNames = true;
  nameHelp(S.data);
  renderInspector();
  try {
    if (file) {
      await importLanguage(nameCode, file);
      labels.invalidate();
      if (S.desc) await open(S.desc, { force: true });
    } else if (source.version) {
      // Desktop's revision change takes the existing pack-refresh path, including Studio and Save guards.
      const result = await api(`api/names/download?lang=${nameCode}&version=${encodeURIComponent(source.version)}`, {
        method: 'POST',
      });
      if (!result.ok) throw Error();
    }
  } catch {
    nameError = file
      ? t('Choose the matching official file and allow local storage.')
      : t('Check your connection and retry the language download.');
  } finally {
    fetchingNames = false;
    if (S.data) nameHelp(S.data);
    renderInspector();
  }
}

/** Whether there are recipes to break blocks down with. With a game there may be later, and rawHtml says how. */
const hasRaw = () => !NO_GAME || !!S.data.recipes;
const hasMaterials = (data) => data.mats.some((m) => m.total) || data.emats.length || data.cmats.length;
function matHeadHtml(n, extra = '') {
  const back = t(S.counts ? 'Back to build progress' : 'Back to overview');
  const download = t('Download materials as JSON');
  const actions = `
    <button class="link" id="copy-mats" data-tip="${t('Copy as text')}">${ICON.copy}${t('Copy')}</button>
    <button class="link" id="json-mats" aria-label="${download}" data-tip="${download}">${ICON.download}JSON</button>`;
  return `<div class="panel-head mat-head"><h3 id="materials" tabindex="-1">${t(zones?.focus ? 'Materials · Whole build' : 'Materials')}</h3>
    <div class="mat-actions">
      ${!zones?.focus && hasMaterials(S.data) ? `<button type="button" class="icon-btn sm" id="back-mats" aria-label="${back}" data-tip="${back}">${ICON.up}</button>` : ''}
      ${n == null ? '' : actions}
    </div></div>
    ${
      hasRaw()
        ? `<div class="seg flat mat-mode" role="radiogroup" aria-label="${t('Count materials as')}">${[
            ['blocks', t('Blocks')],
            ['raw', t('Raw materials')],
          ]
            .map(
              ([k, l]) =>
                `<button type="button" role="radio" aria-checked="${S.matMode === k}" data-mat-mode="${k}">${l}</button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${nameAction(S.data)}
    ${waitingForMaterials() ? `<div class="mats-more" role="status">${t('Waiting for updated material counts…')}</div>` : ''}
    ${n == null ? '' : `<div class="mat-tools"><input class="mat-filter" id="mat-filter" placeholder="${t('Filter {n} materials', { n })}" value="${esc(S.matQuery)}">${extra}</div>`}`;
}

/** Raw ingredients and leftovers after crediting verified placements. */
function rawCounts(data) {
  const rec = data.recipes;
  if (!rec) return null;
  const need = new Map();
  for (const m of data.mats) {
    const n = S.status ? m.left : m.total;
    const id = m.item === 'minecraft:air' ? m.n : m.item; // water and fire stay as they are
    if (n) need.set(id, (need.get(id) || 0) + n);
  }
  for (const m of S.hideItems ? [] : data.emats) need.set(m.id, (need.get(m.id) || 0) + m.total); // progress doesn't track entities
  const { raw, left } = rawMaterials(need, rec.items);
  const sorted = (m) => [...m].sort((a, b) => b[1] - a[1] || nameOf(a[0]).localeCompare(nameOf(b[0]), lang));
  const r = { raw: sorted(raw), left: sorted(left) };
  if (S.status && data.mats.some((m) => m.unverified))
    r.estimate = t('Unchecked blocks count as missing, even for leftovers.');
  if (S.status && S.statusErr)
    r.estimate = [t('Progress update failed. Showing the last known counts.'), r.estimate].filter(Boolean).join(' ');
  r.note = r.left.length
    ? t('Each craft is rounded up. Left over: {items}', {
        items: r.left.map(([id, n]) => `${fmt.format(n)} ${nameOf(id)}`).join(', '),
      })
    : '';
  return r;
}

function rawHtml(data, q) {
  if (waitingForMaterials()) return `<section class="panel">${matHeadHtml(null)}</section>`;
  const r = rawCounts(data);
  if (!r)
    return `<section class="panel">${matHeadHtml(null)}<div class="mats-more">${t('Raw materials use the recipes of the server you play on. Open this build in a singleplayer world, or on a server that runs Litescape.')}</div></section>`;
  const rows = r.raw.filter(([id]) => !q || matches(id, q));
  const icon = (id) => {
    const m = data.mats.find((m) => m.n === id);
    const src = m ? matIcon(m) : textureUrl(data.recipes.items[id]?.i);
    return src ? `<img alt="" src="${src}">` : '<span></span>';
  };
  const entities = data.emats.length && !S.hideItems;
  return `<section class="panel">${matHeadHtml(r.raw.length, hideItemsHtml(data.emats.length))}${r.estimate ? `<div class="mats-more">${r.estimate}</div>` : ''}<div class="mats">${rows
    .map(([id, n]) => {
      const sub = stacks(n, id, data.recipes.items[id]?.stack);
      return `<div class="mat">${icon(id)}<span class="m-name">${esc(nameOf(id))}${sub ? `<span class="m-sub">${sub}</span>` : ''}</span><span class="m-count"><b class="num">${fmt.format(n)}</b></span></div>`;
    })
    .join('')}${!rows.length && q ? `<div class="mats-more">${t('No matching materials')}</div>` : ''}</div>${
    S.status && (!r.estimate || entities)
      ? `<div class="mats-more">${t(entities ? 'For the blocks not placed yet, plus every entity item.' : 'For the blocks not placed yet.')}</div>`
      : ''
  }${r.note ? `<div class="mats-more">${esc(r.note)}</div>` : ''}</section>`;
}

function stacks(count, id, limit) {
  const [boxes, full, rest] = bundles(count, id, limit);
  return [boxes && t('{n} shulkers', { n: boxes }), full && t('{n} stacks', { n: full }), rest]
    .filter(Boolean)
    .join(' + ');
}

function renderLayers() {
  const data = S.data;
  if (!data) return;
  $('layers').hidden = $('overlay').hidden === false;
  views.update($('overlay').hidden);
  const top = zones?.bounds?.max[1] ?? data.size[1] - 1;
  for (const b of $('layer-mode').children) b.setAttribute('aria-checked', String(b.dataset.mode === S.layerMode));
  const sl = $('layer-slider');
  const wrap = $('layer-slider-wrap');
  if (S.layerMode === 'order') {
    const n = steps()?.values.length ?? 0;
    sl.min = '0';
    sl.max = String(n);
    sl.value = String(S.step);
    sl.setAttribute('aria-label', t('Stage'));
    wrap.setAttribute('aria-disabled', 'false');
    $('layer-value').textContent = String(Math.min(S.step + 1, n));
    wrap.hidden = n === 0;
  } else {
    sl.min = String(zones?.bounds?.min[1] ?? 0);
    sl.max = String(top);
    sl.value = String(S.layerY);
    sl.setAttribute('aria-label', t('Layer'));
    wrap.setAttribute('aria-disabled', String(S.layerMode === 'all'));
    $('layer-value').textContent = `y ${data.origin[1] + S.layerY}`; // a coordinate, the same in every language
    wrap.hidden = top === +sl.min;
  }
  renderStep();
}

const WARN = [
  [ACTIVATES, t("These can fire as soon as they're placed. Check what they face first.")],
  [FLUID, t("Water goes in once the blocks under and around it are placed, so it doesn't flow over the build.")],
  [LAVA, t('Lava goes in after the water. Water flowing onto a lava source turns it into obsidian.')],
  [FLOATING, t('Some have nothing to place against yet. Put temporary blocks next to them.')],
  [FALLS, t('Some fall without a block under them. Put temporary ones there.')],
];
// What a stage holds, by its phase in order.js, then whether its blocks hang on others.
const STAGE_KIND = [
  [t('Blocks'), t('Torches, doors and other attached blocks')],
  [t('Redstone'), t('Redstone')],
  [t('Water'), t('Water')],
  [t('Plants that need water'), t('Plants that need water')],
  [t('Lava'), t('Lava')],
];

function renderOrderEnd() {
  const card = $('order-card');
  const complete = isLive() && S.data.scope === S.sig && placementComplete(S);
  const title = t(complete ? 'Every block is placed' : 'End of build preview');
  if (card.textContent !== title) card.innerHTML = `<div class="hc-title">${complete ? ICON.check : ''}${title}</div>`;
}

/** Order mode's card: what the next stage holds, where, and what to watch out for. A box frames its blocks. */
function renderStep() {
  const card = $('order-card');
  const d = S.data;
  card.hidden = S.layerMode !== 'order' || $('layers').hidden;
  const build = card.hidden ? null : steps();
  const done = !build || S.step >= build.values.length;
  if (nextBox.visible !== !done) needsRender = true;
  nextBox.visible = !done;
  if (card.hidden) return;
  if (!build) {
    card.innerHTML = `<div class="hc-sub">${t('Working out the build order…')}</div>`;
    return;
  }
  if (done) return renderOrderEnd();
  const { order, flags, starts, values } = build;
  const [sx, sy, sz] = d.size;
  const lo = [sx, sy, sz],
    hi = [0, 0, 0],
    count = new Map();
  let warn = 0;
  for (let k = starts[S.step]; k < starts[S.step + 1]; k++) {
    const i = order[k];
    const p = [i % sx, (i / (sx * sz)) | 0, ((i / sx) | 0) % sz];
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], p[a]);
      hi[a] = Math.max(hi[a], p[a] + 1);
    }
    const index = blockAt(d.sec, i);
    const mid = d.palette[index].mid;
    const amount = d.itemAmount(index, p[0], p[1], p[2]);
    if (amount) count.set(mid, (count.get(mid) || 0) + amount);
    warn |= flags[k];
  }
  nextBox.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
  nextBox.scale.set(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  needsRender = true;
  const v = values[S.step];
  const kind = STAGE_KIND[Math.floor(v / 2 / sy)][v % 2];
  const mats = [...count].sort((a, b) => b[1] - a[1]);
  const MAX = 8;
  card.innerHTML = `<div class="hc-sub">${t('Stage {n} of {total}', { n: S.step + 1, total: values.length })} · y ${d.origin[1] + (Math.floor(v / 2) % sy)}</div>
    <div class="hc-title">${kind}</div>
    <div class="hc-items">${mats
      .slice(0, MAX)
      .map(
        ([mid, n]) =>
          `<div><span class="hc-n num">${fmt.format(n)}×</span><img class="hc-icon" alt="" src="${matIcon(d.mats[mid])}">${esc(d.mats[mid].name)}</div>`,
      )
      .join('')}${mats.length > MAX ? `<div class="hc-sub">${t('{n} more', { n: mats.length - MAX })}</div>` : ''}</div>
    ${WARN.filter(([f]) => warn & f)
      .map(([, text]) => `<div class="hc-status oc-warn">${ICON.alert}${text}</div>`)
      .join('')}`;
}

function viewScope(desc) {
  const { type, id } = desc;
  const shared = type === 'shared' && findShared(id);
  const source = type === 'file' ? (EXPORT ? location.pathname : 'file') : viewServer();
  return viewpointScope(desc, source, S.api, shared, viewSig(desc));
}

function publicShare(id) {
  if (!isLive() || readOnly || S.access?.id === id || !S.connected) return null;
  const shared = findShared(id);
  return shareable(shared, location) && !isHidden(shared) && !isPending(shared) ? shared : null;
}

const views = viewMenu({
  icons: ICON,
  toast,
  current() {
    if (!S.data || S.loadingKey || take || S.data.scope !== S.sig) return null;
    if (S.desc.type !== 'file' && (!S.connected || !viewAccount(S.api))) return null;
    return S.layerMode === 'order' && !S.data.build ? null : S.data;
  },
  keyFor: (data) => (data.viewKey ??= viewpointKey(data.scope, data)),
  capture: () =>
    snapshot(
      camera,
      controls.target,
      orthoH,
      zones?.order && S.layerMode === 'order' ? { ...S, step: zones.order.ranks[S.step] } : S,
    ),
  recall: restoreView,
  share: () => S.desc?.type === 'shared' && !S.data?.swapped && publicShare(S.desc.id),
});

function followView(payload) {
  const shared = publicShare(S.desc.id);
  if (!shared || take || S.data.swapped || S.data.scope !== viewScope(S.desc)) return;
  const view = linkedView(payload, shared, S.data);
  if (view) restoreView(view, true);
}

function restoreView(view, shared = false) {
  if (!validView(view, S.data)) return;
  turn = null;
  S.data.pendingView = null;
  if (view.layerMode === 'order' && !steps()) {
    S.data.pendingView = { view, shared };
    return;
  }
  const { layerMode, layerY, step, filter, ghosts, terrain, spawn, iso } = view;
  // Older All and Order views stored the box top even when the layer slider was untouched.
  const layerChosen =
    view.layerChosen ?? (layerMode === 'single' || layerMode === 'below' || layerY !== S.data.size[1] - 1);
  S.pendingFit = S.jump = S.data.walkStage = false;
  S.focus = S.walk = null;
  syncWalkBox();
  Object.assign(S, { layerMode, layerY, layerChosen, step, filter, ghosts, terrain, spawn, iso });
  if (zones?.bounds) {
    if (layerMode === 'order') S.step = steps().ranks.findIndex((rank) => rank >= step);
    if (layerY < zones.bounds.min[1] || layerY > zones.bounds.max[1]) S.layerY = zoneTop(S.data, zones.bounds, iso);
  }
  camera = restoreCamera(view, controls, persp, ortho);
  orthoH = view.halfHeight;
  resize();
  controls.update();
  syncPreset();
  syncShaderView();
  renderLayers();
  renderInspector();
  remesh();
}

function setLayer(mode, y) {
  if (!S.data) return;
  S.data.pendingView = null;
  const bounds = zones?.bounds;
  const top = bounds?.max[1] ?? S.data.size[1] - 1;
  if (mode === 'order' && S.layerMode !== 'order') {
    if (steps()) S.step = firstToDo();
    else S.jump = true;
  }
  if (mode === 'single' && y == null && !S.layerChosen) {
    y = bounds
      ? zoneTop(S.data, bounds, S.iso)
      : topY(S.data.sec, (p) => {
          const block = S.data.palette[p];
          return block && !block.air && !block.t && (S.iso < 0 || block.mid === S.iso);
        });
  }
  if (mode) S.layerMode = mode;
  if (y != null) {
    S.layerY = Math.max(bounds?.min[1] ?? 0, Math.min(top, y));
    S.layerChosen = true;
  }
  renderLayers();
  remesh();
}

function setStep(n) {
  const build = S.data && steps();
  if (!build) return;
  const step = Math.max(0, Math.min(build.values.length, n));
  if (step !== S.step) $('order-card').scrollTop = 0;
  S.step = step;
  renderLayers();
  remesh();
}

/** Blueprint (an orthographic camera) framed from `preset`'s side, or for null the perspective camera at its angle and size. */
function setBlueprint(preset, keep = true) {
  if (S.data) S.data.pendingView = null;
  turn = null;
  const was = camera;
  const off = camera.position.clone().sub(controls.target);
  camera = preset ? ortho : persp;
  if (camera !== was) {
    if (!preset) off.setLength(orthoH / ortho.zoom / TAN);
    camera.position.copy(controls.target).add(off);
    camera.quaternion.copy(was.quaternion);
    controls.object = camera;
    if (SH.settings.enabled) remesh(); // shaders are off in Blueprint, and the plain view needs its own meshes
  }
  if (preset) {
    S.preset = preset;
    camera.position.copy(controls.target).add(new THREE.Vector3(...PRESETS[preset]));
    fit();
  }
  if (keep) keepLayout('litweb.camera', preset || ''); // a reload restores this window's choice without making it the default
  resize();
  controls.update();
  syncShaderView();
  syncPreset();
}

/** Marks the preset Blueprint looks from, if it wasn't turned away from it. */
function syncPreset() {
  const on = camera === ortho;
  const dir = camera.position.clone().sub(controls.target).normalize();
  for (const b of $('cam-mode').children) b.setAttribute('aria-checked', String(!!b.dataset.cam === on));
  $('cam-preset').hidden = !on;
  for (const b of $('cam-preset').children)
    b.setAttribute('aria-checked', String(on && dir.dot(new THREE.Vector3(...PRESETS[b.dataset.preset])) > 0.9999));
}

$('cam-mode').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cam]');
  if (b) setBlueprint(b.dataset.cam && S.preset);
});
$('cam-preset').addEventListener('click', (e) => {
  const p = e.target.closest('[data-preset]')?.dataset.preset;
  if (p) lookFrom(PRESETS[p], p);
});

controls.addEventListener('start', () => {
  if (S.data) S.data.pendingView = null;
  turn = null;
});
/** Turns the camera round the target to look from `dir`. Blueprint then switches to `preset`'s side, if one is given. */
function lookFrom(dir, preset) {
  if (S.data) S.data.pendingView = null;
  const done = () => preset && camera === ortho && setBlueprint(preset);
  const pos = camera.position.clone(),
    at = controls.target.clone();
  stopGlide(controls);
  camera.position.copy(pos);
  controls.target.copy(at);
  // Heading and tilt turn separately, so the view can't spin round as it reaches Top or Bottom.
  const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)),
    end = new THREE.Spherical().setFromVector3(new THREE.Vector3(...dir)),
    dPhi = end.phi - from.phi;
  let dTheta = end.theta - from.theta;
  dTheta -= 2 * Math.PI * Math.round(dTheta / (2 * Math.PI)); // the short way round
  const now = Math.abs(dTheta) + Math.abs(dPhi) < 1e-3 || matchMedia('(prefers-reduced-motion: reduce)').matches;
  turn = { from, dTheta, dPhi, t0: now ? -Infinity : performance.now(), done };
  needsRender = true;
}

// The view cube's faces: side, outward normal, and the face's right and down, all in the world (north is -Z).
const CUBE = [
  ['top', [0, 1, 0], [1, 0, 0], [0, 0, 1], t('Top')],
  ['bottom', [0, -1, 0], [1, 0, 0], [0, 0, -1], t('Bottom')],
  ['front', [0, 0, 1], [1, 0, 0], [0, -1, 0], t('Compass: S'), t('From the south')],
  ['back', [0, 0, -1], [-1, 0, 0], [0, -1, 0], t('Compass: N'), t('From the north')],
  ['right', [1, 0, 0], [0, 0, -1], [0, -1, 0], t('Compass: E'), t('From the east')],
  ['left', [-1, 0, 0], [0, 0, 1], [0, -1, 0], t('Compass: W'), t('From the west')],
];
const cube = $('nav-cube');
cube.firstElementChild.innerHTML = CUBE.map(([side, n, r, d, label, tip]) => {
  const css = (v, k = 1) => [v[0] * k, -v[1] * k, v[2] * k]; // CSS's y points down
  const m = [...css(r), 0, ...css(d), 0, ...css(n), 0, ...css(n, 26), 1];
  // The cells round the label are the face's edges and corners, which look from between this side and the next.
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((c) => {
    if (c === 4) return '<i></i>';
    const dir = [0, 1, 2].map((a) => n[a] + ((c % 3) - 1) * r[a] + (((c / 3) | 0) - 1) * d[a]);
    return `<i aria-hidden="true" data-dir="${dir}"></i>`;
  });
  const name = tip ? `${label} · ${t(SIDES[side])}` : label; // the letter, then Blueprint's name for that side
  return `<button type="button" data-side="${side}" aria-label="${esc(name)}"${tip ? ` data-tip="${esc(tip)}"` : ''} style="transform: matrix3d(${m})">${cells.join('')}<span>${esc(label)}</span></button>`;
}).join('');
let cubePress = null;
let cubeDragged = false;
cube.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || cubePress) return;
  // Capture on the original cell so a tap still clicks that edge or corner.
  e.target.setPointerCapture(e.pointerId);
  cubePress = e;
  cubeDragged = false;
});
cube.addEventListener('pointermove', (e) => {
  if (e.pointerId !== cubePress?.pointerId) return;
  if (!cubeDragged) {
    if (Math.hypot(e.clientX - cubePress.clientX, e.clientY - cubePress.clientY) < 5) return;
    cubeDragged = true;
    cube.classList.add('dragging');
    controls.dispatchEvent({ type: 'start' });
    controls._handleMouseDownRotate(cubePress);
  }
  controls._handleMouseMoveRotate(e);
});
function endCubeDrag(e) {
  if (e.pointerId !== cubePress?.pointerId) return;
  cubePress = null;
  cube.classList.remove('dragging');
  if (cubeDragged) controls.dispatchEvent({ type: 'end' });
}
cube.addEventListener('pointerup', endCubeDrag);
cube.addEventListener('pointercancel', endCubeDrag);
cube.addEventListener('lostpointercapture', endCubeDrag);
cube.addEventListener('click', (e) => {
  if (cubeDragged && e.detail) return;
  const side = e.target.closest('[data-side]')?.dataset.side;
  const dir = e.target.closest('[data-dir]')?.dataset.dir;
  if (dir) lookFrom(dir.split(',').map(Number));
  else if (side) lookFrom(PRESETS[side], side);
});
let cubeWas = '';
/** Turns the view cube with the camera. */
function syncCube() {
  const e = new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion).transpose().elements;
  const flip = [1, -1, 1, 1]; // CSS's y points down
  const m = `matrix3d(${e.map((v, i) => +(v * flip[i % 4] * flip[i >> 2]).toFixed(4))})`;
  if (m !== cubeWas) cube.firstElementChild.style.transform = cubeWas = m;
}

$('layer-mode').addEventListener('click', (e) => {
  const m = e.target.closest('[data-mode]')?.dataset.mode;
  if (m) setLayer(m);
});
$('layer-slider').addEventListener('input', (e) =>
  S.layerMode === 'order'
    ? setStep(+e.target.value)
    : setLayer(S.layerMode === 'all' ? 'below' : null, +e.target.value),
);

document.addEventListener(
  'click',
  (e) => {
    if (!e.target.closest?.('button[aria-disabled="true"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);
$('nav').addEventListener('click', (e) => {
  const ans = e.target.closest('[data-answer]');
  if (ans) {
    e.stopPropagation();
    answer(ans.dataset.answer, ans.dataset.accept === 'true');
    return;
  }
  const hide = e.target.closest('[data-hide]');
  if (hide) {
    e.stopPropagation();
    setHidden(hide.dataset.hide, !S.hidden.has(`${viewServer()}:${hide.dataset.hide}`));
    return;
  }
  const expand = e.target.closest('[data-expand]');
  if (expand) {
    e.stopPropagation();
    const key = expand.dataset.expand;
    S.expanded.set(key, expand.getAttribute('aria-expanded') !== 'true');
    renderNav();
    return;
  }
  if (e.target.closest('[data-show-hidden]')) {
    S.showHidden = !S.showHidden;
    renderNav();
    return;
  }
  const share = e.target.closest('[data-share]');
  if (share) {
    e.stopPropagation();
    const p = S.api.placements.find((x) => x.id === share.dataset.share);
    if (p?.sharedId) open({ type: 'placement', id: p.id });
    else sharePlacement(share.dataset.share);
    return;
  }
  if (e.target.closest('#open-file')) return openFile();
  const row = e.target.closest('[data-desc]');
  if (row && popKey(e)) return openInNewWindow(JSON.parse(row.dataset.desc));
  if (row) open(JSON.parse(row.dataset.desc));
});
$('nav').addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-desc]')) {
    e.preventDefault();
    if (popKey(e)) openInNewWindow(JSON.parse(e.target.dataset.desc));
    else e.target.click();
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...$('nav').querySelectorAll('[data-desc]')];
    const i = rows.indexOf(document.activeElement);
    if (i >= 0) {
      e.preventDefault();
      rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
    }
  }
});

$('inspector').addEventListener('click', (e) => {
  const t = e.target;
  // After a click, the arrow keys are for the layers: here they could share a private build with everyone
  if (t.matches('[type="radio"]:not(:focus-visible)')) t.blur();
  const tab = t.closest('[data-tab]')?.dataset.tab;
  if (tab) return setTab(tab);
  if (t.closest('[data-get-names]')) return getNames();
  if (t.closest('#name-settings')) {
    openSettings();
    $('names-help').scrollIntoView({ block: 'nearest' });
    $('pick-names')?.focus();
    return;
  }
  if (t.closest('#close-inspector')) return toggle('inspector', false);
  const zoneButton = t.closest('#zones button');
  if (zoneButton) return zoneClick(zoneButton);
  const claim = t.closest('[data-claim]')?.dataset;
  if (claim) return claims.change(claim.claim, claim.generation, claim.expected);
  if (pinClick(t)) return;
  if (shaderClick(t)) return;
  const filter = t.closest('[data-filter]')?.dataset.filter;
  if (filter) return setFilter(filter);
  const legend = t.closest('[data-legend]')?.dataset.legend;
  if (legend) return setFilter(legend === '1' || legend === '7' ? 'all' : legend === '2' ? 'remaining' : 'problems');
  const sub = t.closest('[data-substitute]');
  if (sub) return substitute(sub.dataset.for, sub.dataset.substitute, true);
  if (t.closest('[data-swap], [data-unswap], [data-swap-reset]') && !canEditSwaps()) return;
  const sw = t.closest('[data-swap]');
  if (sw) return openSwapPicker(sw.dataset.swap);
  const unsw = t.closest('[data-unswap]');
  if (unsw) return unswap(+unsw.dataset.unswap);
  if (t.closest('[data-swap-save]')) return saveSwapped();
  if (t.closest('[data-update-swaps]')) return updateSwaps('swaps');
  if (t.closest('[data-suggest-swap]')) return updateSwaps('suggest');
  const review = t.closest('[data-preview-swap], [data-accept-swap], [data-deny-swap]')?.dataset;
  if (review?.previewSwap) return previewSuggestion(review.previewSwap);
  if (review) return updateSwaps('answerSwaps', review.acceptSwap || review.denySwap, !!review.acceptSwap);
  const cancel = t.closest('[data-cancel-swap]');
  if (cancel) {
    // An old button can outlive its preview while the replacement view downloads.
    if (!S.preview || S.preview.id !== cancel.dataset.cancelSwap || S.preview.scope !== viewScope(S.desc)) return;
    S.preview = null;
    return reswap();
  }
  const ss = t.closest('[data-share-swaps]');
  if (ss)
    return sharePlacement(
      ss.dataset.shareSwaps,
      (S.swaps.get(keyOf(S.desc)) || []).map(({ from, to }) => [from, to]),
    );
  if (t.closest('[data-swap-reset]')) {
    S.swaps.delete(keyOf(S.desc));
    S.swapOld = false;
    return reswap();
  }
  const un = t.closest('[data-unsubstitute]');
  if (un) return substitute(un.dataset.for, un.dataset.unsubstitute, false);
  if (t.closest('[data-changes]')) return S.changes?.stale ? open(S.desc, { force: true }) : showChanges();
  if (t.closest('[data-changes-toggle]') && S.changes) {
    S.changes.on = !S.changes.on;
    drawChanges();
    return renderInspector();
  }
  const cs = t.closest('[data-change-step]')?.dataset.changeStep;
  if (cs) return stepChange(+cs);
  const w = t.closest('[data-walk]')?.dataset.walk;
  if (w) return walk(+w);
  if (t.closest('.walk-close')) return unwalk();
  const mode = t.closest('[data-mat-mode]')?.dataset.matMode;
  if (mode) {
    S.matMode = mode;
    try {
      localStorage.setItem('litweb.matMode', mode);
    } catch {}
    return renderInspector();
  }
  const mat = t.closest('[data-mat]');
  if (mat) return isolate(+mat.dataset.mat);
  const sn = t.closest('[data-share-now]');
  if (sn) return sharePlacement(sn.dataset.shareNow);
  const ans = t.closest('[data-answer]');
  if (ans) return answer(ans.dataset.answer, ans.dataset.accept === 'true');
  const radius = t.closest('[data-radius]');
  if (radius) return open(S.desc, { force: true, radius: +radius.dataset.radius });
  const mg = t.closest('[data-margin]');
  if (mg) {
    S.margin.set(mg.dataset.for, +mg.dataset.margin);
    return renderInspector();
  }
  const sv = t.closest('[data-save-notes]');
  if (sv) return saveNotes(sv.dataset.saveNotes);
  const ul = t.closest('[data-unlink]');
  if (ul) return link(ul.dataset.for, ul.dataset.unlink, false);
  const ln = t.closest('[data-link]');
  if (ln) return link(ln.dataset.for, $('link-pick')?.value || ln.dataset.link, true);
  const cp = t.closest('[data-check-portals]');
  if (cp) return checkPortals(cp.dataset.checkPortals);
  const rc = t.closest('[data-recapture]');
  if (rc) return recapture(rc.dataset.recapture, 'remove' in rc.dataset ? 0 : undefined);
  const tm = t.closest('[data-terrain]')?.dataset.terrain;
  if (tm) {
    S.terrain = tm;
    return visibilityChanged();
  }
  const us = t.closest('[data-unshare]');
  if (us) return unshare(us.dataset.unshare, us.dataset.keyOf);
  const ld = t.closest('[data-load]');
  if (ld) return loadInGame(ld.dataset.load, 'unload' in ld.dataset);
  const rm = t.closest('[data-remove-player]')?.dataset.removePlayer;
  if (rm) {
    const a = accessTarget();
    const { [rm]: _, ...rest } = a.players;
    return setAccess(a.id, 'players', rest);
  }
  const addp = t.closest('[data-add-player]');
  if (addp) return addPlayer(+addp.dataset.addPlayer);
  const jump = t.closest('#jump-mats, #back-mats');
  if (jump) {
    const target = $(jump.id === 'jump-mats' ? 'materials' : 'jump-mats');
    target.focus({ preventScroll: true });
    const inspector = $('inspector');
    inspector.scrollTop = target.closest('.panel').offsetTop - inspector.querySelector('.tabs').offsetHeight;
    return;
  }
  if (t.closest('#copy-mats')) return copyMaterials();
  if (t.closest('#json-mats')) return downloadMaterials();
  if (t.closest('#copy-block-report')) return copyBlockReport();
  if (t.closest('#ghosts')) return toggleGhosts();
  if (t.closest('#spawn-marks')) return toggleSpawn();
  const wh = t.closest('[data-where]');
  if (wh) return setWhere(wh.dataset.where, wh.getAttribute('aria-checked') !== 'true');
  if (t.closest('#farm-run')) return farmRun();
  if (t.closest('#farm-stop')) return farmStop();
  const pickAs = t.closest('#farm-pick-afk')
    ? 'afk'
    : t.closest('#farm-pick-flip')
      ? 'flip'
      : t.closest('#farm-pick-feed')
        ? 'feed'
        : null;
  if (pickAs) return setPickMode(S.pickMode === pickAs ? null : pickAs);
  const unfeed = t.closest('[data-farm-unfeed]')?.dataset.farmUnfeed;
  if (unfeed) {
    S.farmFeed.delete(unfeed);
    renderFarmMarks();
    renderInspector();
    return $('farm-pick-feed').focus();
  }
  if (t.closest('#farm-clear-afk')) {
    S.farmAfk = null;
    S.farmAfkBlocked = null;
    renderFarmMarks();
    renderInspector();
    return $('farm-pick-afk').focus();
  }
  const ticks = t.closest('[data-farm-ticks]')?.dataset.farmTicks;
  if (ticks) {
    S.farmTicks = Number(ticks);
    return renderInspector();
  }
  const ff = t.closest('[data-farm-flip]')?.dataset.farmFlip;
  if (ff) {
    S.farmFlip.delete(ff); // its row's remove button
    renderFarmMarks();
    renderInspector();
    return $('farm-pick-flip').focus();
  }
  const fi = t.closest('[data-farm-item]')?.dataset.farmItem;
  if (fi) {
    S.farmTargets.has(fi) ? S.farmTargets.delete(fi) : S.farmTargets.add(fi);
    return renderInspector();
  }
});
// Pointing at a picked block's row lights it up in the view.
// One row at a time is lit, with its block: whichever the pointer or keyboard focus reached last.
const farmRowAt = (el) => el?.closest?.('[data-farm-mark]')?.dataset.farmMark ?? null;
const farmHotAt = (at) => {
  if (at === S.farmHot) return;
  S.farmHot = at;
  for (const r of document.querySelectorAll('.farm-row')) r.classList.toggle('hot', r.dataset.farmMark === at);
  renderFarmMarks();
};
$('inspector').addEventListener('mouseover', (e) =>
  farmHotAt(farmRowAt(e.target) ?? farmRowAt(document.activeElement)),
);
$('inspector').addEventListener('mouseleave', () => farmHotAt(farmRowAt(document.activeElement)));
$('inspector').addEventListener('focusin', (e) => farmHotAt(farmRowAt(e.target)));
$('inspector').addEventListener('focusout', (e) =>
  farmHotAt(farmRowAt(e.relatedTarget) ?? farmRowAt($('inspector').querySelector('.farm-row:hover'))),
);
$('inspector').addEventListener('mousedown', (e) => {
  if (e.target.closest('[data-add-player]')) e.preventDefault(); // keep focus in the field so the list stays open
});
$('inspector').addEventListener('change', (e) => {
  if (e.target.matches(':is(select, [type="range"]):not(:focus-visible)')) e.target.blur(); // see click, above
  if (e.target.id === 'link-pick') {
    S.linkPick = e.target.value;
    renderInspector(); // Connect connects that one
  }
  if (e.target.dataset.tick) return setGathered(e.target.dataset.tick, e.target.checked);
  if (e.target.id === 'mat-hide') {
    S.hideGot = e.target.checked;
    return renderInspector();
  }
  if (e.target.id === 'mat-items') {
    S.hideItems = e.target.checked;
    try {
      localStorage.setItem('litweb.hideItems', S.hideItems ? '1' : '0');
    } catch {}
    return renderInspector();
  }
  if (e.target.id === 'farm-dim') {
    S.farmDim = e.target.value;
    S.farmBiome = `minecraft:${BIOMES[S.farmDim][0]}`;
    return renderInspector();
  }
  if (e.target.id === 'farm-biome') S.farmBiome = e.target.value;
  const feedAt = e.target.dataset?.farmFeed;
  if (feedAt) {
    S.farmFeed.set(feedAt, e.target.value);
    renderFarmMarks();
    return renderInspector();
  }
  if (e.target.id === 'farm-agree') {
    S.farmAgree = e.target.checked;
    return renderInspector();
  }
  if (e.target.name === 'access') {
    const a = accessTarget();
    setAccess(a.id, e.target.value, a.players);
    if (e.target.value === 'players') requestAnimationFrame(() => $('access-add')?.focus());
  }
  shaderChange(e.target);
});
$('nav').addEventListener('input', (e) => {
  if (e.target.id !== 'file-filter') return;
  S.fileQuery = e.target.value;
  renderNav();
});
$('inspector').addEventListener('input', (e) => {
  if (e.target.closest('#zones')) return zoneInput(e.target);
  if (e.target.id === 'mat-filter') {
    S.matQuery = e.target.value;
    renderInspector();
  }
  if (e.target.dataset.at) {
    const pl = S.api.placements.find((p) => p.id === e.target.dataset.for);
    if (pl) S.at.set(pl.id, Object.assign([...atOf(pl)], { [e.target.dataset.at]: e.target.value }));
    renderInspector();
  }
  if (e.target.id === 'pin-text' && S.pinDraft) {
    S.pinDraft.text = e.target.value;
    $('inspector').querySelector('[data-pin-save]').disabled = S.busy.has('pins') || !e.target.value.trim(); // no re-render: IME composition
  }
  if (e.target.id === 'notes-edit') {
    const id = e.target.dataset.for;
    const saved = findShared(id)?.notes || '';
    const saving = S.busy.has(`notes:${id}`);
    // While a save is pending, typing the old text can be a new edit.
    if (!saving && e.target.value === saved) S.notes.delete(id);
    else S.notes.set(id, e.target.value);
    // No re-render per keystroke: that would cut off IME composition.
    $('save-notes').disabled = saving || e.target.value.trim() === saved;
  }
  if (e.target.id === 'access-add') {
    S.accessQuery = e.target.value;
    S.accessSel = 0;
    renderInspector();
  }
  shaderInput(e.target);
});
$('inspector').addEventListener('focusin', (e) => {
  if (e.target.id !== 'access-add') return;
  S.accessOpen = true;
  e.target.setAttribute('aria-expanded', 'true');
});
$('inspector').addEventListener('focusout', (e) => {
  if (e.target.id === 'access-add') {
    S.accessOpen = false;
    e.target.setAttribute('aria-expanded', 'false');
  }
});
$('inspector').addEventListener('keydown', (e) => {
  if (e.target.id === 'pin-text' && e.key === 'Enter' && !e.isComposing) savePinDraft();
  if (S.pinDraft && e.key === 'Escape' && e.target.closest('#pins')) {
    e.stopPropagation();
    cancelPin();
  }
  if (e.key === 'Escape' && e.target.id === 'sh-search' && e.target.value) {
    e.stopPropagation();
    SH.query = '';
    renderInspector();
  }
  if (e.target.id === 'access-add') {
    const n = $('access-sugg').querySelectorAll('[data-add-player]').length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      e.preventDefault();
      S.accessSel = (S.accessSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      renderInspector();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      addPlayer(S.accessSel);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (S.accessQuery) {
        S.accessQuery = '';
        renderInspector();
      } else e.target.blur();
    }
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target.matches('[role="tab"]')) {
    e.preventDefault();
    setTab(SH.tab === 'details' ? 'shaders' : 'details');
    $(`tab-${SH.tab}`)?.focus();
  }
});
$('chips').addEventListener('click', (e) => {
  if (e.target.closest('[data-open-shaders]')) openShaderTab();
});
$('inspector').addEventListener(
  'toggle',
  (e) => {
    if (e.target.matches('details.more')) SH.moreOpen = e.target.open;
  },
  true,
);
$('inspector').addEventListener('mouseover', (e) => {
  const m = e.target.closest('[data-mat]');
  hlUniform.value = m ? +m.dataset.mat : -1;
  needsRender = true;
});
$('inspector').addEventListener('mouseleave', () => {
  hlUniform.value = -1;
  needsRender = true;
});

function visibilityChanged() {
  if (S.data) S.data.pendingView = null;
  renderInspector();
  remesh();
}

function toggleGhosts() {
  S.ghosts = !S.ghosts;
  visibilityChanged();
}

function setFilter(f) {
  if (!S.status || (S.filter === f && !S.data?.pendingView)) return;
  S.filter = f;
  S.pendingFit = true; // a filter can leave a handful of blocks; frame them
  visibilityChanged();
}
function isolate(idx) {
  S.iso = S.iso === idx ? -1 : idx;
  S.pendingFit = true;
  visibilityChanged();
  if (S.iso >= 0)
    toast(
      t('Showing only {name}', { name: S.data.mats[idx].name }),
      t('Press Esc to show everything'),
    ).dataset.isolation = '';
}

// Resolves true once the player agrees to merge `shares` into the one they're sharing.
function confirmMerge(shares, hasZones) {
  const d = $('merge-dialog');
  $('merge-text').textContent = t(
    "This placement overlaps {names}, so sharing it merges them into one share. Who can see it, notes, contributors and connected parts carry over. You can't split them again.",
    { names: new Intl.ListFormat(lang).format(shares.map((s) => `“${s.name}”`)) },
  );
  $('merge-title').textContent = t(shares.length ? 'Merge with your other shares?' : 'Update copy');
  d.querySelector('[value="merge"]').textContent = t(shares.length ? 'Merge and share' : 'Update copy');
  if (!shares.length) $('merge-text').textContent = '';
  if (hasZones)
    $('merge-text').textContent += ` ${t('Merging or changing blocks, size or dimension removes construction zones.')}`;
  d.returnValue = '';
  d.showModal(); // Cancel comes first, so it has the focus
  return new Promise((done) => d.addEventListener('close', () => done(d.returnValue === 'merge'), { once: true }));
}

/** swaps: the open view's [from, to] pairs; only the owner's Update copy sends them. */
async function sharePlacement(id, swaps = []) {
  if (S.busy.has(id)) return;
  const p = S.api.placements.find((x) => x.id === id);
  // The server folds your overlapping shares in this dimension into this one, so ask first.
  const shift = p && movedAt(p) ? atOf(p).map((v, k) => +v - p.origin[k]) : [0, 0, 0];
  const merges = p?.boxes?.length
    ? mergesWith(
        p.boxes.map((b) => b.map((v, i) => v + shift[i % 3])),
        sharedList().filter((s) => s.mine && s.dim === S.api.dim && s.id !== p.sharedId),
      )
    : [];
  const hasZones = [...merges, findShared(p?.sharedId)].some((s) => s?.zones?.length);
  if ((merges.length || hasZones) && !(await confirmMerge(merges, hasZones))) return;
  S.busy.add(id);
  renderNav();
  renderInspector();
  try {
    // Update copy keeps the surroundings it had (and recaptures them where the placement now is).
    const ter = S.api.terrain;
    // Without permission the stored margin still goes along, so the server keeps (not drops) the snapshot.
    const margin = p?.sharedId
      ? Math.min(findShared(p.sharedId)?.margin ?? 0, ter?.capture ? ter.maxMargin : Infinity)
      : ter?.capture && p
        ? pickedMargin(p)
        : 0;
    const at =
      p && movedAt(p)
        ? `&at=${atOf(p)
            .map((v) => +v)
            .join(',')}`
        : '';
    const sw = swaps.length ? `&swaps=${encodeURIComponent(JSON.stringify(swaps))}` : '';
    const pinsToShare = () => {
      if (!p || p.sharedId || merges.length) return [];
      const size = boxSize(p.boxes);
      return lists
        .pinsForTransfer(keyOf({ type: 'placement', id }))
        .filter((pin) => pin.at.every((value, axis) => value >= 0 && value < size[axis]));
    };
    if (pinsToShare().length > MAX_PINS) throw new Error(t('A build can have at most 50 notes'));
    const made = await api(`api/share?id=${encodeURIComponent(id)}&margin=${margin}${at}${sw}`, { method: 'POST' });
    S.at.delete(id);
    const kept = pinsToShare();
    if (kept.length > MAX_PINS)
      toast(t("Couldn't save the notes"), t('A build can have at most 50 notes'), { error: true });
    else if (kept.length)
      await api('api/pins', { method: 'POST', body: JSON.stringify({ id: made.id, pins: kept }) }).catch((err) =>
        toast(t("Couldn't save the notes"), err.message, { error: true }),
      ); // a new share takes the placement's notes; the share itself is done either way
    toast(
      p?.sharedId ? t('Shared copy updated') : t('Shared “{name}”', { name: p?.name ?? t('placement') }),
      // A merge keeps the access of the share it folds into, like Update copy.
      t(p?.sharedId || merges.length ? 'Who can see it stays the same.' : 'Only you can see it so far.'),
      p?.sharedId || merges.length
        ? {}
        : {
            action: t('Choose who'),
            run: () => {
              S.scrollToAccess = true; // the Access panel shows once the placement and its shared copy are loaded
              open({ type: 'placement', id });
              renderInspector();
            },
          },
    );
  } catch (err) {
    toast(t("Couldn't share"), err.message, { error: true });
  } finally {
    S.busy.delete(id);
    renderNav();
    renderInspector();
  }
}
async function unshare(sharedId, placementId) {
  try {
    await api(`api/unshare?id=${encodeURIComponent(sharedId)}`, { method: 'POST' });
    const pid = placementId || S.api.placements?.find((p) => p.sharedId === sharedId)?.id;
    if (pid && S.desc?.type === 'shared' && S.desc.id === sharedId)
      open({ type: 'placement', id: pid }, { replace: true });
    toast(
      t('Stopped sharing'),
      t('Other players can no longer see it.'),
      pid ? { action: t('Undo'), run: () => sharePlacement(pid) } : {},
    );
  } catch (err) {
    toast(t("Couldn't stop sharing"), err.message, { error: true });
  }
}

// Keep the old export:<name> records separate. A name can belong to several builds.
const gatheredKey = () => (EXPORT ? `html:${EXPORT.gatheredId}` : keyOf(S.desc));
function gathered() {
  return lists.gathered(gatheredKey());
}
function setGathered(n, on) {
  lists.setGathered(gatheredKey(), n, on, S.data.legacyTicks.get(n), S.data.spongeTicks?.[n]);
  renderInspector();
}

function waitingForMaterials() {
  return S.materialsPending && !S.statusErr;
}

function materialsChecked() {
  return isLive() && !!S.statusSig && !S.statusErr && !S.materialsPending && !S.swapOld;
}

function downloadMaterials() {
  if (S.matMode === 'raw' && waitingForMaterials()) return renderInspector();
  const raw = S.matMode === 'raw' && hasRaw() ? rawCounts(S.data) : null;
  const json = materialsJson(S.data, { checked: materialsChecked(), hideItems: S.hideItems, raw });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  link.download = 'materials.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function copyBlockReport() {
  const text = reportText(S.data.blockReport, reportLabels);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const field = $('block-report-text');
    field.value = text;
    $('block-report-dialog').showModal();
    field.select();
    return;
  }
  toast(t('Copied'), t('Block IDs'));
}

$('block-report-dialog').addEventListener('close', () => {
  $('block-report-text').value = '';
});

function copyMaterials() {
  if (S.matMode === 'raw' && waitingForMaterials())
    return toast(t('Waiting for updated material counts…'), '', { icon: ICON.retry });
  const d = S.data;
  const checked = materialsChecked();
  let rows = d.mats
    .filter((m) => m.total)
    .sort((a, b) => b.total - a.total)
    .map((m) => {
      if (!S.status) return `${m.name}\t${m.total}\t${stacks(m.total, m.item, m.stack)}`;
      const remaining = materialRemaining(m, checked);
      return remaining === null
        ? `${m.name}\t${t('Remaining unknown')}\t${t('{n} total', { n: m.total })}`
        : `${m.name}\t${t('{n} left', { n: remaining })}\t${m.ok}/${m.total}`;
    })
    .concat(
      (S.hideItems ? [] : d.emats).map(
        (m) => `${m.name}\t${m.total}\t${t(S.status ? 'Entity item, not checked' : 'Entity item')}`,
      ),
    )
    .concat((S.hideItems ? [] : d.cmats).map((m) => `${m.name}\t${m.total}\t${t('In containers')}`));
  const r = S.matMode === 'raw' && rawCounts(d);
  if (r) rows = r.raw.map(([id, n]) => `${nameOf(id)}\t${n}\t${stacks(n, id, d.recipes.items[id]?.stack)}`);
  const text = [r?.estimate, rows.join('\n'), r?.note].filter(Boolean).join('\n\n');
  navigator.clipboard.writeText(text).then(
    () => toast(t('Copied material list'), t('{n} materials', { n: rows.length })),
    () => toast(t("Couldn't copy"), t('The browser blocked clipboard access'), { error: true }),
  );
}

function composing() {
  return !$('shot-controls').hidden;
}

function shotFrame({ width, height } = $('stage').getBoundingClientRect()) {
  const edge = Number($('shot-size').value);
  const current = (width - inset) / height;
  const aspect = { wide: 16 / 9, tall: 9 / 16, square: 1, current }[$('shot-ratio').value];
  const w = Math.max(1, Math.round(edge * Math.min(1, aspect)));
  const h = Math.max(1, Math.round(edge / Math.max(1, aspect)));
  // Keep the same span on the shorter axis, even when switching to portrait.
  return { w, h, span: Math.min(1, current) / Math.min(1, w / h) };
}

function previewShot(view) {
  const { w, h, span } = shotFrame(view);
  const scale = Math.min((view.width - inset) / w, view.height / h);
  $('shot-pixels').value = `${w} × ${h}`;
  Object.assign($('shot-frame').style, {
    width: `${w * scale}px`,
    height: `${h * scale}px`,
  });
  // The live canvas extends beyond the frame. Expand its projection by the same factor.
  return (span * view.height) / (h * scale);
}

function screenshot() {
  if (!S.data || composing()) return;
  hideHover();
  $('shot-controls').hidden = $('shot-mask').hidden = false;
  resize();
  $('shot-size').focus();
}

function closeShot() {
  if (!composing()) return;
  $('shot-controls').hidden = $('shot-mask').hidden = true;
  resize();
  $('act-shot').focus();
}

$('shot-controls').addEventListener('change', resize);
$('shot-cancel').addEventListener('click', closeShot);

// toBlob snapshots synchronously, so the live view can be restored before encoding finishes.
async function shotBlob(size) {
  const shaded = shaderOn();
  const output = shaded ? $('gl-iris') : canvas;
  const gl = shaded ? iris.gl : renderer.getContext();
  try {
    if (size) {
      // Only report GL errors raised by this capture, not a previous frame.
      while (!gl.isContextLost() && gl.getError() !== gl.NO_ERROR) {}
      if (gl.isContextLost()) throw new Error('Lost WebGL context');
      const { w, h, span } = size;
      frameCamera(w, h, 0, span);
      if (!shaded) renderer.setDrawingBufferSize(w, h, 1);
    } else if (!shaded) frameCamera(canvas.clientWidth, canvas.clientHeight, 0);
    if (shaded) renderIris(performance.now(), size && [size.w, size.h]);
    else renderer.render(scene, camera);
    if (size && (gl.drawingBufferWidth !== size.w || gl.drawingBufferHeight !== size.h || gl.getError()))
      throw new Error('Screenshot render failed');
    return new Promise((ok, fail) => output.toBlob((b) => (b ? ok(b) : fail(new Error('empty canvas')))));
  } finally {
    resize();
    if (shaded && size) renderIris(performance.now());
  }
}

$('shot-save').addEventListener('click', async () => {
  if (!S.data) return closeShot();
  const file = fileName(S.data.name || findShared(S.desc.id)?.name, '.png');
  const size = shotFrame();
  closeShot();
  try {
    const blob = await shotBlob(size);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t('Screenshot saved'), file);
  } catch {
    const hint = Math.max(size.w, size.h) > 1920 ? t('Try a lower resolution.') : t('Try again');
    toast(t("Couldn't save screenshot"), hint, { error: true });
  }
});

// Browsers without an image clipboard don't offer the copy, and Shift+S says why.
const canCopyImage =
  typeof ClipboardItem === 'function' &&
  !!navigator.clipboard?.write &&
  ClipboardItem.supports?.('image/png') !== false;
function copyScreenshot() {
  if (!S.data) return;
  const fail = (why) => toast(t("Couldn't copy"), why, { error: true });
  if (!canCopyImage) return fail(t("This browser can't copy images"));
  // Safari copies an image only when write() runs inside the key or click handler, so it gets a promise for the blob.
  const blob = shotBlob(composing() ? shotFrame() : undefined);
  try {
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(
      () => toast(t('Screenshot copied')),
      () => fail(t('The browser blocked clipboard access')),
    );
  } catch {
    fail(t("This browser can't copy images")); // an older ClipboardItem that takes no promise
  }
}

// Each window or tab keeps its own panels in sessionStorage, which outlives reloads and Minecraft restarting but not
// the window. localStorage keeps the last choice made anywhere, for windows opened after it.
const LAYOUT = ['litweb.sidebar', 'litweb.inspector', 'litweb.tab', 'litweb.camera'];
function keepLayout(key, value) {
  try {
    sessionStorage.setItem(key, value);
    localStorage.setItem(key, value);
  } catch {}
}

// Video records the 3D view only, never the panels around it.
const VIDEO = videoType(); // '' where this browser can't record a canvas, and the commands stay hidden
let meshesShown = 0; // counts meshes that show the view as it was when they arrived
$('act-record').hidden = !VIDEO || !HTMLElement.prototype.showPopover; // the palette still has the commands

/** Records a turntable (one turn around the build) or a timelapse of Order mode's stages, then downloads it. */
async function record(kind) {
  if (!S.data || take || !VIDEO) return;
  closeShot();
  turn = null;
  const { data, desc } = S,
    shaded = shaderOn();
  const was = {
    pos: camera.position.clone(),
    at: controls.target.clone(),
    mode: S.layerMode,
    y: S.layerY,
    step: S.step,
  };
  const me = { cancelled: false };
  take = me;
  const back = document.activeElement;
  if (narrow.matches) for (const panel of ['sidebar', 'inspector']) toggle(panel, false); // they'd cover Cancel
  const held = [$('sidebar'), $('inspector'), $('layers'), document.querySelector('.topbar'), canvas];
  for (const el of held) el.inert = true;
  hideHover();
  $('stage').classList.add('recording');
  $('rec').hidden = false;
  $('rec-cancel').focus();
  const label = (text, p) => {
    if ($('rec-label').textContent !== text) $('rec-label').textContent = text; // it's a live region
    $('rec-bar').setAttribute('aria-valuenow', String(Math.round(p * 100)));
    $('rec-bar').firstElementChild.style.width = `${p * 100}%`;
  };
  // A timelapse leaves the order when a stage of it has too many blocks for this device.
  const stale = () => S.data !== data || shaderOn() !== shaded || (kind === 'timelapse' && S.layerMode !== 'order');
  const changed = () => new Error(t('The view changed, so the recording stopped.'));
  const title = kind === 'turntable' ? t('Recording turntable') : t('Recording build timelapse');
  // Waits a frame at a time until ready(); false once the take is cancelled. Throws if the view changes meanwhile.
  const until = async (ready) => {
    for (;;) {
      if (me.cancelled) return false;
      if (stale()) throw changed();
      if (ready()) return true;
      await new Promise(requestAnimationFrame);
    }
  };
  let video = null;
  try {
    if (kind === 'timelapse') {
      setLayer('order');
      label(t('Working out the build order…'), 0);
      if (!(await until(() => steps()))) return;
    }
    label(title, 0);
    const shots = kind === 'timelapse' ? timelapse(steps().values.length) : [[-1, TURN_FRAMES]];
    const total = shots.reduce((n, [, f]) => n + f, 0);
    if (!shaded) renderer.setDrawingBufferSize(WIDTH, HEIGHT, 1);
    frameCamera(WIDTH, HEIGHT, 0); // the video is centred on the whole frame, like a screenshot
    video = recordCanvas(shaded ? $('gl-iris') : canvas, VIDEO);
    const off = was.pos.clone().sub(was.at).toArray();
    const t0 = performance.now();
    let i = 0;
    for (const [step, frames] of shots) {
      if (video.full) break;
      if (step >= 0) {
        const shown = meshesShown;
        setStep(step);
        if (!(await until(() => meshesShown > shown))) return;
      }
      for (let f = 0; f < frames && !video.full; f++, i++) {
        if (me.cancelled) return;
        if (stale()) throw changed();
        if (kind === 'turntable') camera.position.fromArray(turnOffset(off, i)).add(was.at);
        camera.lookAt(was.at);
        const now = t0 + (i * 1000) / FPS;
        await video.frame(() => (shaded ? renderIris(now, [WIDTH, HEIGHT]) : renderer.render(scene, camera)));
        label(title, (i + 1) / total);
      }
    }
    const cut = video.full;
    const blob = await video.stop();
    video = null;
    const type = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm';
    const file = fileName(data.name || findShared(desc.id)?.name, `-${kind}.${type}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); // the desktop app's Save dialog reads it later
    toast(t('Video saved'), cut ? `${file} · ${t('Cut short at the size limit')}` : file);
  } catch (e) {
    toast(t("Couldn't record the video"), e?.message || String(e), { error: true });
  } finally {
    video?.cancel();
    take = null;
    for (const el of held) el.inert = false;
    $('stage').classList.remove('recording');
    $('rec').hidden = true;
    if (S.data === data) {
      camera.position.copy(was.pos);
      controls.target.copy(was.at);
    }
    if (S.data === data && kind === 'timelapse') {
      Object.assign(S, { layerMode: was.mode, layerY: was.y, step: was.step });
      renderLayers();
      remesh();
    }
    resize();
    controls.update();
    back?.focus?.();
  }
}

$('rec-cancel').addEventListener('click', () => {
  if (take) take.cancelled = true;
});
$('rec-menu').addEventListener('toggle', (e) => {
  if (e.newState !== 'open') return;
  const r = $('act-record').getBoundingClientRect(),
    m = $('rec-menu');
  m.style.top = `${r.bottom + 6}px`;
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
  m.querySelector('button').focus();
});
$('rec-menu').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') e.stopPropagation(); // it closes the menu only
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...$('rec-menu').querySelectorAll('button')];
  items[
    (items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  ].focus();
});
$('rec-menu').addEventListener('click', (e) => {
  const kind = e.target.closest('[data-record]')?.dataset.record;
  if (!kind) return;
  $('rec-menu').hidePopover();
  $('act-record').focus();
  record(kind);
});

const EXP = { seq: 0, raw: null, page: null, error: '', big: 0, coords: false, withNotes: false, notes: '' };

const sizeText = (bytes) =>
  new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: bytes < 1e6 ? 'kilobyte' : 'megabyte',
    maximumFractionDigits: bytes < 1e6 ? 0 : 1,
  }).format(bytes / (bytes < 1e6 ? 1e3 : 1e6));

// "Use my Minecraft textures": the textures in a visitor's own game file or resource pack, over the open look (pack.js).
const OWN = {
  name: '', // of the file last picked
  pack: null, // that file, read
  on: false, // its textures are showing
  ready: null, // settles once the file kept from the last visit is read; a view waits for it
  busy: false,
  error: '',
};
// The public viewer also accepts resource packs on touch devices.
const touch = matchMedia('(pointer: coarse) and (hover: none)');
const infoOnly = () => touch.matches && !demoTextures;
const launchers = ['Minecraft Launcher', 'Prism Launcher', 'Modrinth App', 'CurseForge'];
const isWin = /Win/.test(navigator.platform);
const jarFolders = isMac
  ? [
      '~/Library/Application Support/minecraft/versions',
      '~/Library/Application Support/PrismLauncher/libraries/com/mojang/minecraft',
      '~/Library/Application Support/ModrinthApp/meta/versions',
      '~/Documents/curseforge/minecraft/Install/versions',
    ]
  : isWin
    ? [
        '%APPDATA%\\.minecraft\\versions',
        '%APPDATA%\\PrismLauncher\\libraries\\com\\mojang\\minecraft',
        '%APPDATA%\\ModrinthApp\\meta\\versions',
        '%USERPROFILE%\\curseforge\\minecraft\\Install\\versions',
      ]
    : [
        '~/.minecraft/versions',
        '~/.local/share/PrismLauncher/libraries/com/mojang/minecraft',
        '~/.local/share/ModrinthApp/meta/versions',
        '~/curseforge/minecraft/Install/versions',
      ];
let launcher = 0;

/** The file's textures showed at the last visit, so show them again, if the browser still has the file. */
async function restoreOwn() {
  let name = null;
  try {
    name = localStorage.getItem('litweb.textures');
  } catch {}
  if (!name) return;
  await loadKept();
  if (OWN.pack) {
    OWN.on = true;
    usePack(OWN.pack);
    return;
  }
  rememberOwn(false);
  toast(t('This browser no longer has {name}', { name }), t('Pick it again to see your Minecraft textures.'), {
    icon: ICON.folder,
    action: t('Choose file…'),
    run: openLookDialog,
  });
}

/** Reads the file kept in this browser, if there is one. A browser that never answers mustn't hold up the build. */
async function loadKept() {
  try {
    const kept = await Promise.race([keptFile(), new Promise((_, fail) => setTimeout(fail, 3000))]);
    if (kept) Object.assign(OWN, { pack: await readPack(kept.file), name: kept.name });
  } catch {}
}

function rememberOwn(on) {
  try {
    if (on) localStorage.setItem('litweb.textures', OWN.name);
    else localStorage.removeItem('litweb.textures');
  } catch {}
}

/** Switches the open view between the file's textures and the open look. */
async function showOwn(on) {
  OWN.on = on;
  rememberOwn(false);
  usePack(on ? OWN.pack : null);
  renderLook();
  const ok = await reswap(on ? t("Couldn't read {name}.", { name: OWN.name }) : undefined);
  if (on && OWN.on && ok) rememberOwn(true); // once it showed, so a file that breaks the page isn't back after a reload
  return ok;
}

async function pickOwn(file) {
  if (OWN.busy) return;
  Object.assign(OWN, { busy: true, error: '' });
  renderLook();
  const { name } = file;
  let pack = null;
  try {
    pack = await readPack(file);
  } catch (err) {
    OWN.error =
      err.message === 'not-zip'
        ? t("{name} isn't a Minecraft .jar or a resource pack .zip.", { name })
        : err.message === 'no-textures'
          ? t(
              '{name} has no block textures. Pick the .jar named after a Minecraft version, not one for Fabric or Forge.',
              {
                name,
              },
            )
          : t("Couldn't read {name}.", { name });
  }
  OWN.busy = false;
  if (!pack) return openLookDialog();
  Object.assign(OWN, { name, pack });
  $('look-dialog').close();
  const kept = keepFile(file).then(
    () => true,
    () => false,
  );
  if (!(await showOwn(true))) return showOwn(false);
  const ids = (S.data?.tex || []).filter((x) => !x.img);
  const n = ids.filter((x) => pack.has(x.id)).length;
  toast(
    t('Showing the textures in {name}', { name }),
    !demoTextures && n < ids.length
      ? t(
          savedLook
            ? "It has {n} of this build's {total} textures."
            : "It has {n} of this build's {total} textures. The rest are Litescape's own.",
          { n, total: ids.length },
        )
      : '',
  );
  if (!(await kept)) {
    rememberOwn(false);
    forgetFile().catch(() => {}); // the one kept before
    toast(t("This browser can't keep the file"), t('Pick it again the next time you open this page.'));
  }
}

async function forgetOwn() {
  await forgetFile().catch(() => {}); // a browser that can't keep files has none to forget
  const was = OWN.on;
  Object.assign(OWN, { pack: null, name: '', error: '' });
  if (was) showOwn(false);
  else renderLook();
}

async function openLookDialog() {
  if (!OWN.pack && !infoOnly()) await loadKept();
  renderLook();
  if (!$('look-dialog').open) $('look-dialog').showModal();
}

const shownLook = new Map(); // element id -> the HTML last put in it
/** What says which look is showing: the note on the view, the row in Settings and the dialog. */
function renderLook() {
  const own = OWN.on && t('Textures from {name}', { name: esc(OWN.name) });
  const look = savedLook
    ? t('Textures saved with the build')
    : namedLook
      ? t('Textures from {name}', { name: esc(namedLook) })
      : t("Litescape's own look");
  const put = (id, html) => {
    if (shownLook.get(id) === html) return;
    const focused = $(id).contains(document.activeElement) && document.activeElement.id;
    $(id).innerHTML = html;
    shownLook.set(id, html);
    if (focused) ($(focused) || $('look-pick'))?.focus();
  };
  $('look-note').hidden = !S.data || !openLook() || demoTextures;
  put(
    'look-note',
    infoOnly()
      ? `<button type="button" class="link" data-look>${look}</button>`
      : `<span>${own || look}</span><button type="button" class="link" data-look>${own ? t('Change') : t('Use my Minecraft textures')}</button>`,
  );
  put('set-look-now', own || look);
  put('look-title', infoOnly() ? (savedLook ? t('Textures') : look) : t('Use my Minecraft textures'));
  put('look-body', lookHtml());
}

function lookHtml() {
  if (infoOnly() && savedLook) return `<p>${t('Textures saved with the build')}</p>`;
  if (infoOnly() && namedLook)
    return `<p>${t("Textures it doesn't have, and the shapes of blocks, are Litescape's own.")}</p>`;
  if (infoOnly())
    return `<p>${t("This page draws builds with Litescape's own textures and block shapes, not Minecraft's. On a computer that has Minecraft, it can use your game's textures instead.")}</p>`;
  const error = OWN.error ? `<p class="look-error" role="alert">${esc(OWN.error)}</p>` : '';
  const promise = t('The file stays on this device. Nothing is uploaded.');
  if (OWN.pack) {
    const fallback = savedLook
      ? t('Missing textures use the ones saved with the build.')
      : demoTextures
        ? t('Missing textures use the site default.')
        : t("Textures it doesn't have, and the shapes of blocks, are Litescape's own.");
    return `<div class="set-card"><div class="set-row"><div class="set-text"><span id="look-on-l">${t('Textures from {name}', { name: esc(OWN.name) })}</span><p>${fallback}</p></div><button type="button" class="switch" role="switch" id="look-on" aria-checked="${OWN.on}" aria-labelledby="look-on-l"></button></div></div>
      <p class="set-note">${promise}</p>${error}
      <div class="btn-row look-btns"><button type="button" class="btn" id="look-pick">${t('Choose another file…')}</button><button type="button" class="btn" id="look-forget">${t('Forget this file')}</button></div>`;
  }
  const path = jarFolders[launcher];
  const how = isMac
    ? t('Press Choose file, then ⇧⌘G. Paste this and press Return:')
    : isWin
      ? t('Press Choose file. Paste this in the File name box and press Enter:')
      : t('Press Choose file, then Ctrl+L. Paste this and press Enter:');
  const picker = `<p>${t("See builds with the textures of your own Minecraft: pick the game's .jar file, or a resource pack .zip.")} <b>${promise}</b></p>
    <div class="look-drop"><button type="button" class="btn primary" id="look-pick">${t('Choose file…')}</button>${touch.matches ? '' : `<span>${t('or drop it here')}</span>`}</div>${error}`;
  if (touch.matches) return picker;
  return `${picker}
    <h3 id="look-where-l">${t("Where the game's .jar is")}</h3>
    <select class="opt-select" id="look-where" aria-labelledby="look-where-l">${launchers.map((l, i) => `<option value="${i}"${i === launcher ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <p>${how}</p>
    <div class="look-path"><code>${esc(path)}</code>${navigator.clipboard ? `<button type="button" class="icon-btn sm" id="look-copy" aria-label="${t('Copy')}" data-tip="${t('Copy')}">${ICON.copy}</button>` : ''}</div>
    <p>${t('Then open the folder of your Minecraft version and pick the .jar in it.')}</p>`;
}

$('look-note').addEventListener('click', (e) => e.target.closest('[data-look]') && openLookDialog());
$('set-look').addEventListener('click', openLookDialog);
$('look-body').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.id;
  if (id === 'look-pick') $('look-file').click();
  else if (id === 'look-forget') forgetOwn();
  else if (id === 'look-copy') copyToast(e.target.closest('button'), jarFolders[launcher]);
  else if (id === 'look-on') showOwn(!OWN.on);
});
$('look-body').addEventListener('change', (e) => {
  launcher = +e.target.value;
  renderLook();
});
$('look-file').addEventListener('change', (e) => {
  const [file] = e.target.files;
  e.target.value = ''; // so picking the same file again counts as a change
  if (file) pickOwn(file);
});
$('look-dialog').addEventListener('close', () => {
  OWN.error = '';
  if (document.activeElement === document.body && !demoTextures) $('look-note').querySelector('button').focus();
});
const dropsFile = (e) => openLook() && !infoOnly() && e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => {
  if (dropsFile(e)) e.preventDefault();
});
addEventListener('drop', (e) => {
  if (!dropsFile(e)) return;
  // Elsewhere on the page other files, such as schematics, aren't this dialog's.
  const file = [...e.dataTransfer.files].find((f) => $('look-dialog').open || /\.(jar|zip)$/i.test(f.name));
  if (!file) return;
  e.preventDefault();
  const inPicker = demoTextures && $('look-dialog').open && $('look-dialog').contains(e.target);
  if (inPicker || !document.querySelector('dialog[open]:not(#look-dialog)')) pickOwn(file);
});

/** Opens the export dialog and builds the file, so it can say what's in it and how big it is before it's saved. */
function openExport() {
  if (!S.data || EXPORT) return;
  const pl = S.desc.type === 'placement' ? S.api.placements?.find((p) => p.id === S.desc.id) : null;
  const shared = S.desc.type === 'shared' ? findShared(S.desc.id) : pl?.sharedId && findShared(pl.sharedId);
  const pins = pinSource(lists.pinsForTransfer);
  Object.assign(EXP, {
    desc: S.desc,
    swaps: activeSwaps().map(({ from, to }) => ({ from, to })),
    raw: null,
    coords: false,
    withNotes: false,
    notes: shared?.notes || '',
    pins: pins.list.filter((p) => p.at.every((v, a) => v >= 0 && v < pinBox(S.data)[1][a])),
    withPins: !pins.sh || !!pins.sh.manage, // yours go along; someone else's share's only when you choose
  });
  $('export-dialog').returnValue = '';
  $('export-dialog').showModal(); // Cancel comes first, so it has the focus
  buildExport();
}

async function buildExport() {
  const seq = ++EXP.seq;
  EXP.page = null;
  EXP.error = '';
  // The page carries one block per position, air included, which it unpacks all at once when it opens.
  EXP.big = S.data && cells(S.data) > 16_777_216 ? cells(S.data) : 0;
  renderExport();
  if (EXP.big) return;
  try {
    if (!EXP.raw) {
      const raw = await api(viewUrl(EXP.desc)); // a fresh copy: the open one has the viewer's own fields added
      raw.blocks = await sectionsOf(raw);
      if (seq !== EXP.seq) return; // A canceled read must not replace the next export's cached blocks.
      delete raw.sections;
      EXP.raw = raw;
    }
    const view = { ...EXP.raw };
    if (EXP.swaps.length) await withSwaps(view, EXP.swaps);
    // A standalone page never builds another export.
    const { exportFromViewer } = await import('./export.js');
    const page = await exportFromViewer(view, {
      name: viewName(EXP.desc) || EXP.raw.name || t('Untitled'),
      notes: EXP.withNotes ? EXP.notes : '',
      pins: EXP.withPins ? EXP.pins : [],
      coords: EXP.coords,
      swaps: EXP.swaps.map(({ from, to }) => [from, to]),
      version: S.api.version,
      look: OWN.on ? 'file' : namedLook && openLook() ? 'embedded' : S.api.look,
    });
    if (seq === EXP.seq) EXP.page = page;
  } catch (err) {
    if (seq === EXP.seq) EXP.error = t(err.message);
  }
  if (seq === EXP.seq) renderExport();
}

function renderExport() {
  const p = EXP.page;
  const name = viewName(EXP.desc) || EXP.raw?.name || t('Untitled');
  const row = (id, label, on, sub) =>
    `<div class="set-row"><div class="set-text"><span id="${id}-l">${label}</span><p>${sub}</p></div><button type="button" class="switch" role="switch" id="${id}" aria-checked="${on}" aria-labelledby="${id}-l"></button></div>`;
  if (EXP.big) {
    $('export-body').innerHTML =
      `<p class="export-size bad" role="alert">${t('{name} is too big for a web page: it has {n} blocks counting the air, and a page holds up to 16,777,216.', { name: esc(name), n: EXP.big.toLocaleString(lang) })}</p>
      <p>${t('Send the schematic file instead. Anyone with the Litescape app can open it.')}</p>`;
    $('export-save').disabled = true;
    return;
  }
  let size;
  if (EXP.error) size = `<p class="export-size bad" role="alert">${esc(EXP.error)}</p>`;
  else if (!p) size = `<p class="export-size"><span class="spinner xs"></span>${t('Building the file…')}</p>`;
  else
    size = `<p class="export-size${p.bytes > WARN_BYTES ? ' bad' : ''}" role="status"><b>${esc(p.file)}</b> · ${sizeText(p.bytes)}${
      p.bytes > MAX_BYTES
        ? ` · ${t('Too big to send. Export a smaller part of the build.')}`
        : p.bytes > WARN_BYTES
          ? ` · ${t("Most chat apps and mail servers won't take a file this big.")}`
          : ''
    }</p>`;
  // A schematic file has no place in a world, so it has no coordinates to switch on.
  const switches =
    (EXP.desc.type === 'file'
      ? ''
      : row(
          'export-coords',
          t('World coordinates'),
          EXP.coords,
          EXP.coords
            ? t('Positions are where the build is in the world.')
            : t("Off: positions count from the build's corner, so the file doesn't say where it is."),
        )) +
    (EXP.notes ? row('export-notes', t('Notes'), EXP.withNotes, t('What the designer wrote for builders.')) : '') +
    (EXP.pins.length
      ? row(
          'export-pins',
          t('Notes on blocks'),
          EXP.withPins,
          t('The {n} numbered notes pinned to blocks.', { n: EXP.pins.length }),
        )
      : '');
  const focused = document.activeElement?.id;
  $('export-body').innerHTML =
    `<p>${t('One file that opens in any browser, with no Minecraft, Litescape or internet. Send it however you like.')}</p>
    <h3>${t('In the file')}</h3>
    <ul class="export-list">
      <li>${ICON.check}<span>${t(p?.hasContents ? 'The blocks of {name}, its materials and what its containers hold' : 'The blocks and materials of {name}', { name: `<b>${esc(name)}</b>` })}</span></li>
      ${
        EXP.swaps.length
          ? `<li>${ICON.check}<span>${t('With the blocks replaced in this view: {list}', { list: esc(new Intl.ListFormat(lang).format(EXP.swaps.map(({ from, to }) => t('{from} → {to}', { from: nameOf(from), to: nameOf(to) })))) })}</span></li>`
          : ''
      }
      <li>${ICON.check}<span>${t(openLook() && !OWN.on && !namedLook ? "The build's block textures ({n}), in Litescape's own look" : "The build's block textures ({n}), from the resource pack you're viewing with. These are game textures from Minecraft or the pack.", { n: p ? p.textures : '…' })}</span></li>
      ${p?.named ? `<li>${ICON.check}<span>${t('Block and item names where available. Some may appear in English or as IDs.')}</span></li>` : ''}
      <li>${ICON.check}<span>${t('The Litescape viewer, to show it in 3D')}</span></li>
    </ul>
    ${p?.missingNameLanguages.length ? `<p class="set-note" role="status">${t('Some game names are missing in {languages}. The viewer may show English names or IDs instead.', { languages: esc(new Intl.ListFormat(lang).format(p.missingNameLanguages.map((code) => LANGS[code]))) })}</p>` : ''}
    ${switches ? `<div class="set-card">${switches}</div>` : ''}
    <p class="set-note">${t("Never in the file: player names, skins, who helped build it, the schematic's author, the server's name and address, and the land around the build.")}</p>
    ${size}`;
  $('export-save').disabled = !p || p.bytes > MAX_BYTES;
  if (focused?.startsWith('export-')) $(focused)?.focus(); // the switch that was just flipped
}

$('export-body').addEventListener('click', (e) => {
  const sw = e.target.closest('.switch');
  if (!sw) return;
  if (sw.id === 'export-coords') EXP.coords = !EXP.coords;
  else if (sw.id === 'export-pins') EXP.withPins = !EXP.withPins;
  else EXP.withNotes = !EXP.withNotes;
  buildExport();
});
$('export-dialog').addEventListener('close', () => {
  if ($('export-dialog').open) return; // The dialog reopened before this close event arrived.
  EXP.seq++; // drop a build still on its way
  const p = EXP.page;
  EXP.raw = EXP.page = null; // up to 100 MB
  if ($('export-dialog').returnValue !== 'save' || !p) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([p.html], { type: 'text/html' }));
  a.download = p.file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // a save dialog may still be open
  toast(t('Web page saved'), p.file);
});

function toggle(which, force) {
  const app = $('app');
  const show = force ?? app.classList.contains(`no-${which}`);
  const btn = $(`toggle-${which}`);
  const closes = !show && !app.classList.contains(`no-${which}`);
  if (show && narrow.matches) toggle(which === 'sidebar' ? 'inspector' : 'sidebar', false); // they'd cover each other
  app.classList.toggle(`no-${which}`, !show);
  if (which === 'sidebar') $('sidebar').inert = !show; // still visible while sliding out
  if (which === 'inspector' && show && S.data && SH.tab === 'shaders') refreshShaderPacks();
  btn.setAttribute('aria-pressed', String(show));
  if (!narrow.matches) keepLayout(`litweb.${which}`, show ? '1' : '0');
  else {
    document.querySelector('.main').inert = !app.classList.contains('no-sidebar'); // the backdrop covers it
    if (show || closes) (show && which === 'sidebar' ? $('close-sidebar') : btn).focus();
  }
  setTimeout(resize, 200);
}
/** Shows the panels this window last had. A narrow one starts with both closed, and that isn't kept for a wide one. */
function restorePanels() {
  for (const panel of ['sidebar', 'inspector']) {
    let hide = narrow.matches;
    try {
      hide ||= sessionStorage.getItem(`litweb.${panel}`) === '0';
    } catch {}
    $('app').classList.toggle(`no-${panel}`, hide);
    if (panel === 'sidebar') $('sidebar').inert = !!take || hide;
    $(`toggle-${panel}`).setAttribute('aria-pressed', String(!hide));
  }
  document.querySelector('.main').inert = false;
}
narrow.addEventListener('change', restorePanels);

$('toggle-sidebar').addEventListener('click', () => toggle('sidebar'));
for (const id of ['close-sidebar', 'scrim']) $(id).addEventListener('click', () => toggle('sidebar', false));
$('toggle-inspector').addEventListener('click', () => toggle('inspector'));
$('act-refresh').addEventListener('click', () => S.desc && open(S.desc, { force: true }));
$('act-fit').addEventListener('click', fit);
$('act-shot').addEventListener('click', screenshot);
$('act-export').addEventListener('click', openExport);
$('act-shaders').addEventListener('click', () => setShaderEnabled(!SH.settings.enabled));
$('open-palette').addEventListener('click', () => openPalette(''));

// Picking walks the voxel grid along the mouse ray, which is much faster than a triangle raycast.
const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
let shiftHeld = false;
function updateShift(e) {
  if (shiftHeld !== e.shiftKey && S.pickMode === 'measure') pickQueued = true;
  shiftHeld = e.shiftKey;
}
document.addEventListener('keydown', updateShift);
document.addEventListener('keyup', updateShift);

let lastMouse = null,
  downAt = null;
canvas.addEventListener('pointermove', (e) => {
  lastMouse = e;
  pointerAim = true;
  shiftHeld = e.shiftKey;
  pickQueued = true;
});
canvas.addEventListener('pointerleave', () => {
  lastMouse = null;
  studio?.tools.hover(null);
  hideHover();
});
canvas.addEventListener('pointerdown', (e) => {
  downAt = e.isPrimary ? [e.clientX, e.clientY] : null; // a second finger makes it a pinch, not a tap
  hideHint();
});
canvas.addEventListener('pointerup', (e) => {
  if (lastMouse?.buttons && e.pointerType === 'mouse') {
    lastMouse = e;
    pickQueued = true;
  }
  if (composing() || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4 || e.button !== 0) return;
  if (COMPARISON) return comparison?.pick(e, ray, camera);
  if (studio) {
    const target = voxelAt(e);
    studio.tools.pick(target && worldPoint([target.x, target.y, target.z]), e.shiftKey);
    return;
  }
  if (narrow.matches && e.isPrimary && !S.pinPick && !S.pickMode && !$('app').classList.contains('no-inspector'))
    return toggle('inspector', false);
  const hit = voxelAt(e);
  if (S.pinPick) return pinBlock(hit);
  if (entityAhead(hit)) return;
  if (S.pickMode === 'measure') {
    if (hit) measureClick(worldPoint(pickCell(hit, e.shiftKey)));
    return;
  }
  if (S.pickMode && hit) return farmClick(hit);
  const block = hit && S.data.palette[blockAt(S.data.sec, hit.i)];
  if (block && !block.t) isolate(block.mid);
  else if (S.iso >= 0) isolate(S.iso); // empty space or the surroundings: show everything again
});
// The wheel zooms towards the block under the pointer, with the pivot at its depth so the zoom can't pass through it.
// Over empty sky it zooms towards the middle as before; this runs before OrbitControls' own wheel listener.
canvas.addEventListener(
  'wheel',
  (e) => {
    const hit = voxelAt(e);
    controls.zoomToCursor = !!hit;
    if (!hit || camera === ortho) return; // Blueprint's zoom doesn't move the camera, so it can't pass through anything
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const depth = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5).sub(camera.position).dot(fwd);
    controls.target.copy(camera.position).addScaledVector(fwd, Math.max(depth, 0.05));
  },
  { capture: true, passive: true },
);
canvas.addEventListener(
  'wheel',
  () => {
    hideHint();
    controls.zoomToCursor = false; // touch pinch keeps zooming towards the middle
  },
  { passive: true },
);

/** The entity under the pointer if the ray reaches it before the block voxelAt found; shader packs don't draw entities. */
function entityAhead(hit) {
  const ent = S.vis && !shaderOn() && !S.pickMode && pickEntity(entityMeshes, ray); // voxelAt has aimed the ray
  return ent && beats(ent, hit, ray.ray, S.data.origin) ? ent.e : null;
}

function voxelAt(e) {
  if (!S.data || !S.vis) return null;
  const r = canvas.getBoundingClientRect();
  return voxelAtNdc(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}

/** The first shown block along the ray through screen point (x, y), from -1 to 1. */
function voxelAtNdc(x, y) {
  return pickVoxel(ray, camera, ndc.set(x, y), S.data.sec, S.vis);
}

// Measure, heads and entities replace the same card. Reuse the markup only while its node is still there.
let previousCardHTML, previousCardNode;
function pick() {
  if (COMPARISON) return;
  if (studio) {
    if (!pointerAim) return;
    camera.updateMatrixWorld();
    const hit = !lastMouse.buttons && voxelAt(lastMouse);
    studio.tools.hover(hit ? worldPoint([hit.x, hit.y, hit.z]) : null);
    return;
  }
  if (composing() || lastMouse.buttons || !S.data || !S.vis) {
    hideHover();
    return;
  }
  camera.updateMatrixWorld();
  const hit = voxelAt(lastMouse);
  const head = S.vis && !shaderOn() && !S.pickMode && heads.pick(ray); // voxelAt aimed the ray; heads draw over the build
  if (head) return showHead(head);
  const ent = entityAhead(hit);
  if (ent) return showEntity(ent);
  if (!hit) {
    hideHover();
    return;
  }
  const d = S.data;
  const measuring = S.pickMode === 'measure';
  S.hover = pickCell(hit, shiftHeld);
  cursor.position.set(...S.hover.map((v) => v + 0.5));
  cursor.scale.setScalar(1);
  cursor.visible = true;
  needsRender = true;
  const card = $('hover');
  if (measuring) {
    const at = worldPoint(S.hover);
    const preview = S.measure.length === 1;
    if (preview) drawMeasure(at);
    card.innerHTML = `<div class="num">${at.join(', ')}</div>${preview ? `<div class="hc-measure num">${spanText(blockSpan(S.measure[0], at).size)}</div>` : ''}`;
    return placeCard(card);
  }
  const e = d.palette[blockAt(d.sec, hit.i)];
  const st = S.status ? S.status[hit.i] : 0;
  const props = propsText(e);
  const want = d.contents?.[`${d.origin[0] + hit.x},${d.origin[1] + hit.y},${d.origin[2] + hit.z}`];
  const html = `<div class="hc-title"><img alt="" src="${matIcon((e.t ? d.tmats : d.mats)[e.mid])}" width="16" height="16" style="image-rendering:pixelated">${esc(nameOf(e.n))}</div>
    ${hasName(e.n) ? '' : `<div class="hc-sub">${esc(e.n)}</div>`}
    ${props && !S.pickMode ? `<div class="hc-sub">${esc(props)}</div>` : ''}
    ${e.t ? `<div class="hc-sub">${d.previewRadius ? t('Preview surroundings') : t('Surroundings, captured {when}', { when: ago(findShared(S.desc.id)?.captured) })}</div>` : ''}
    ${S.pickMode ? '' : `<div class="hc-pos">${d.origin[0] + hit.x}, ${d.origin[1] + hit.y}, ${d.origin[2] + hit.z}</div>`}
    ${itemsHtml(want)}
    ${st ? `<div class="hc-status"><span class="sw" style="width:8px;height:8px;border-radius:2px;background:${STATUS[st].color}"></span>${STATUS[st].label}</div>` : ''}
    ${contentsHtml(hit.i, st, want)}
    ${placedHtml(st, placedAt(hit.i))}`;
  if (html !== previousCardHTML || card.firstChild !== previousCardNode) {
    card.innerHTML = html;
    previousCardHTML = html;
    previousCardNode = card.firstChild;
  }
  placeCard(card);
}

/** Hover for a player's head: who it is. */
function showHead(h) {
  cursor.visible = false;
  S.hover = null;
  needsRender = true;
  const card = $('hover');
  card.innerHTML = `<div class="hc-title">${esc(h.name)}${h.you ? `<span class="you">${t('you')}</span>` : ''}</div>`;
  placeCard(card);
}

/** What the world has where it differs: another block, or the right one in a state the game sets (`wheat[age=2]`). */
function placedHtml(st, placed) {
  if (!placed || (st !== 1 && st !== 3 && st !== 7 && st !== 8)) return '';
  const [n, p] = placed.split('[');
  const props = p ? `  ${propsText({ p: p.slice(0, -1) })}` : '';
  return `<div class="hc-sub">${t('Placed: {block}', { block: esc(nameOf(n) + props) })}</div>`;
}

/** A painting's title, or a name made from its texture id without it. */
const artName = (id) => (nameOf(id) === pretty(id) ? pretty(id.slice(id.lastIndexOf('/') + 1)) : nameOf(id));

/** Hover for an entity: its kind, a painting's art, where it is and what it holds. */
function showEntity(e) {
  const d = S.data;
  const icon = textureUrl(d.icons?.[e.id]);
  cursor.position.set(...e.pos.map((v, k) => v - d.origin[k] + (k === 1 && e.face == null ? 0.5 : 0)));
  cursor.scale.setScalar(0.6);
  cursor.visible = true;
  S.hover = null;
  needsRender = true;
  const card = $('hover');
  const items = (e.items || []).map(([id, n]) => [0, n, '', d.icons?.[id], id]);
  card.innerHTML = `<div class="hc-title">${icon ? `<img alt="" src="${icon}" width="16" height="16" style="image-rendering:pixelated">` : ''}${esc(nameOf(e.id))}</div>
    ${typeof e.art?.[0] === 'string' ? `<div class="hc-sub">${esc(artName(e.art[0]))}</div>` : ''}
    ${S.pickMode ? '' : `<div class="hc-pos">${e.pos.map(Math.floor).join(', ')}</div>`}
    ${itemsHtml(items)}
    ${S.status ? `<div class="hc-status">${t("Build progress doesn't check entities")}</div>` : ''}`;
  placeCard(card);
}

function placeCard(card) {
  card.hidden = false;
  const r = $('stage').getBoundingClientRect();
  const x = lastMouse.clientX - r.left,
    y = lastMouse.clientY - r.top;
  const w = card.offsetWidth,
    h = card.offsetHeight;
  card.style.left = `${Math.max(8, Math.min(r.width - inset - w - 8, x + 16))}px`;
  card.style.top = `${y + 16 + h > r.height ? Math.max(8, y - h - 12) : y + 16}px`;
}
/** What a container in the schematic holds: [[slot, count, own name or '', icon sprite, id], ...]. */
function itemsHtml(items) {
  if (!items?.length) return '';
  const MAX = 9;
  return `<div class="hc-items">${items
    .slice(0, MAX)
    .map(([, n, name, sprite, id]) => {
      const icon = textureUrl(sprite);
      return `<div><span class="hc-n num">${n}×</span>${icon ? `<i class="hc-icon" style="background-image:url(${icon})"></i>` : ''}${esc(name || (id ? nameOf(id) : ''))}</div>`;
    })
    .join(
      '',
    )}${items.length > MAX ? `<div class="hc-sub">${t('{n} more', { n: items.length - MAX })}</div>` : ''}</div>`;
}
function hideHover() {
  $('hover').hidden = true;
  S.hover = null;
  if (measureLine.visible && !S.measure[1]) drawMeasure(); // the line to the pointer goes with it
  if (cursor.visible) {
    cursor.visible = false;
    needsRender = true;
  }
}
function hideHint() {
  const h = $('hint');
  if (h.style.opacity !== '0') {
    h.style.opacity = '0';
    try {
      localStorage.setItem('litweb.hint', '0');
    } catch {}
  }
}

const SH = {
  list: null, // /api/shaders: installed packs, saved settings, featured packs
  settings: { enabled: false, pack: null, time: 2500, rain: 0, scale: 1, options: {} },
  status: 'off', // off | compiling | ready | error
  error: null,
  errors: [],
  live: false,
  meshReady: false,
  schema: [],
  lang: {},
  values: {},
  props: {},
  locked: {},
  sliders: new Set(),
  byName: new Map(),
  screen: [],
  query: '',
  installing: new Set(),
  featured: null,
  tab: 'details',
};
let iris = null;
// Shader packs come from the player's game, so a page without one has none.
if (!NO_GAME)
  try {
    iris = new Iris($('gl-iris'));
    if (!iris.supported) iris = null;
  } catch {
    iris = null;
  }
if (iris)
  iris.onLost = () => {
    SH.status = 'error';
    SH.error = t('The graphics driver reset the shader view. Reload the page to use shaders again.');
    SH.live = false;
    syncShaderView();
    remesh(); // the plain view draws its own meshes
    renderInspector();
  };

// Like Measure, the selection outline is part of the plain scene.
const shaderWanted = () =>
  !!iris &&
  SH.settings.enabled &&
  SH.live &&
  camera === persp &&
  S.pickMode !== 'measure' &&
  !studio?.bounds.box &&
  lightFits();
function shaderOn() {
  return shaderWanted() && SH.meshReady && !!S.data && !iris.lost && $('overlay').hidden;
}
const packName = (id) => SH.list?.packs.find((p) => p.id === id)?.name || String(id || '').replace(/\.zip$/i, '');

/** Draws the shader view at the stage's size, or at `size` ([w, h]) for a video or screenshot. */
function renderIris(now, size) {
  const r = $('stage').getBoundingClientRect();
  if (!r.width || !r.height) return;
  const c = $('gl-iris');
  const scale = Math.min(devicePixelRatio, 1.5) * SH.settings.scale; // heavy packs at full retina resolution are too slow
  const [W, H] = size || [
    Math.max(1, Math.round((r.width - inset) * scale)), // the card covers the rest
    Math.max(1, Math.round(r.height * scale)),
  ];
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  camera.updateMatrixWorld(); // three only does this inside renderer.render, which shader mode skips
  const dt = (now - (renderIris.last || now)) / 1000;
  renderIris.last = now;
  const [sx, sy, sz] = S.data.size;
  iris.render({
    view: camera.matrixWorldInverse.elements,
    fov: THREE.MathUtils.degToRad(camera.getEffectiveFOV()),
    aspect: W / H,
    cam: camera.position.toArray(),
    target: controls.target.toArray(),
    origin: S.data.origin,
    radius: Math.hypot(sx, sy, sz) / 2,
    worldTime: SH.settings.time,
    rain: SH.settings.rain,
    dt,
    ghosts: (!!S.status && S.ghosts) || S.layerMode === 'order',
    hover: S.hover,
    width: W,
    height: H,
  });
  syncCube();
}

function syncShaderView() {
  const on = shaderOn();
  if ($('gl-iris').hidden === on) pickQueued = true;
  $('gl-iris').hidden = !on;
  canvas.style.opacity = on ? '0' : ''; // keeps orbiting and picking; hides the stale frame beside the card
  if (!on) needsRender = true;
  const pill = $('shader-pill');
  const flat = !!S.data && SH.settings.enabled && camera === ortho && !!iris;
  const measuring = !!S.data && SH.settings.enabled && S.pickMode === 'measure' && !!iris;
  $('measure-shaders').hidden = !measuring;
  const showPill = !measuring && ((!!S.data && SH.settings.enabled && SH.status === 'compiling') || flat);
  pill.hidden = !showPill;
  if (flat) pill.textContent = t('Blueprint shows the build without shaders.');
  else if (showPill)
    pill.innerHTML = `<span class="spinner xs"></span>${t('Compiling {name} for the browser…', { name: esc(packName(SH.settings.pack)) })}`;
  renderTop();
}

async function loadShaderIndex() {
  try {
    SH.list = await api('api/shaders');
    Object.assign(SH.settings, SH.list.settings || {});
    SH.settings.options ||= {};
    if (SH.settings.pack && !SH.list.packs.some((p) => p.id === SH.settings.pack)) {
      SH.settings.pack = null;
      SH.settings.enabled = false;
    }
    if (SH.settings.enabled && SH.settings.pack && iris) compileShaders();
  } catch {
    SH.list = SH.list || { packs: [], featured: [], dir: '' };
  }
  if (SH.tab === 'shaders') loadFeatured();
  renderShaderBits();
}

let refreshingPacks = false;
let packListError;
async function refreshShaderPacks() {
  const previous = SH.list;
  if (!previous || refreshingPacks || noShaders()) return;
  refreshingPacks = true;
  packListError?.remove();
  try {
    const list = await api('api/shaders');
    if (SH.list !== previous) return; // an install already supplied a newer list
    SH.list = list;
    if (SH.tab === 'shaders') renderInspector();
  } catch (err) {
    if (SH.list === previous && SH.tab === 'shaders')
      packListError = toast(t("Couldn't load {name}", { name: t('Your packs') }), err.message, {
        error: true,
        action: t('Retry'),
        run: refreshShaderPacks,
      });
  } finally {
    refreshingPacks = false;
  }
}

addEventListener('focus', () => {
  if (S.data && SH.tab === 'shaders' && !$('app').classList.contains('no-inspector')) refreshShaderPacks();
});

async function loadFeatured() {
  if (SH.featured) return;
  SH.featured = { loading: true, list: SH.list?.featured || [] };
  try {
    const r = await api('api/shaders/featured');
    SH.featured = { list: r.featured.length ? r.featured : SH.list?.featured || [], offline: r.offline };
  } catch {
    SH.featured = { list: SH.list?.featured || [], offline: true };
  }
  renderShaderBits();
}

function renderShaderBits() {
  syncShaderView();
  if (SH.tab === 'shaders') renderInspector();
  else renderInspectorTabsOnly();
}
function renderInspectorTabsOnly() {
  const dot = document.querySelector('#tab-shaders');
  if (dot)
    dot.innerHTML = `${t('Shaders')}${SH.settings.enabled ? `<span class="tab-dot" aria-label="${t('on')}"></span>` : ''}`;
}

let compileSeq = 0;
async function compileShaders() {
  const id = SH.settings.pack;
  if (!iris || iris.lost || !id) return;
  const seq = ++compileSeq;
  SH.status = 'compiling';
  SH.error = null;
  renderShaderBits();
  try {
    const body = { pack: id, lang: MC_LOCALE[lang] }; // the pack's own labels, in this language where it has them
    if (SH.settings.options[id]) body.options = SH.settings.options[id];
    const res = await api('api/shaders/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (seq !== compileSeq) return;
    if (
      !(await iris.setPack(
        res,
        (path) => loadPackImage(id, path),
        () => seq === compileSeq,
      ))
    )
      return;
    SH.schema = res.options;
    SH.byName = new Map(res.options.map((o) => [o.n, o]));
    SH.values = Object.fromEntries(res.options.map((o) => [o.n, o.v]));
    SH.lang = res.lang || {};
    SH.props = res.props || {};
    SH.locked = res.locked || {};
    SH.sliders = new Set((SH.props.sliders || '').trim().split(/\s+/));
    SH.blocks = res.blocks || {};
    SH.errors = iris.errors;
    SH.status = 'ready';
    SH.live = true;
    sendEnt();
    remesh();
  } catch (err) {
    if (seq !== compileSeq) return;
    SH.status = 'error';
    SH.error = err.message;
    toast(t("Couldn't load {name}", { name: packName(id) }), err.message, { error: true });
  }
  renderShaderBits();
}

function loadPackImage(pack, path) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = `api/shaders/file?pack=${encodeURIComponent(pack)}&path=${encodeURIComponent(path)}`;
  });
}

/** mc_Entity ids for the view's palette, from the pack's block.properties. */
function sendEnt() {
  if (!S.data || !SH.blocks) return;
  const ent = new Float32Array(S.data.palette.length).fill(-1);
  S.data.palette.forEach((e, i) => {
    const rules = e && !e.air && SH.blocks[e.n];
    if (!rules) return;
    const props = Object.fromEntries(
      (e.p || '')
        .split(',')
        .filter(Boolean)
        .map((kv) => kv.split('=')),
    );
    const hit = rules.find(([, st]) => Object.entries(st).every(([k, vals]) => vals.includes(props[k])));
    if (hit) ent[i] = hit[0];
  });
  worker.postMessage({ type: 'ent', ent });
}

let saveTimer = 0;
function saveShaderSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    api('api/shaders/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(SH.settings),
    }).catch(() => {});
  }, 400);
}

function setShaderEnabled(on) {
  if (noShaders() || !S.data) return; // V and the toolbar button
  if (on && !iris) {
    toast(t("This browser can't run shader packs"), t('It needs WebGL 2 with floating-point render targets.'), {
      error: true,
    });
    return;
  }
  SH.settings.enabled = on;
  saveShaderSettings();
  if (on && !SH.settings.pack) {
    openShaderTab();
    toast(t('Pick a shader pack'), t('Choose one you have, or get a popular one.'));
  } else if (on && !SH.live && SH.status !== 'compiling') compileShaders();
  remesh();
  renderShaderBits();
}

function openShaderTab() {
  if ($('app').classList.contains('no-inspector')) toggle('inspector', true);
  setTab('shaders');
}

function setTab(t) {
  SH.tab = t;
  keepLayout('litweb.tab', t);
  if (t === 'shaders') {
    refreshShaderPacks();
    loadFeatured();
  }
  renderInspector();
}

function selectPack(id) {
  if (!iris) return;
  const changed = id !== SH.settings.pack;
  if (changed) SH.schema = []; // the last pack's settings, until this one's are here
  SH.settings.pack = id;
  SH.settings.enabled = true;
  SH.screen = [];
  SH.query = '';
  saveShaderSettings();
  if (changed || !SH.live) compileShaders();
  remesh();
  renderShaderBits();
}

async function installPack(slug) {
  if (SH.installing.has(slug)) return;
  const f = (SH.featured?.list || SH.list?.featured || []).find((x) => x.slug === slug);
  SH.installing.add(slug);
  renderShaderBits();
  try {
    const r = await api(`api/shaders/install?slug=${encodeURIComponent(slug)}`, { method: 'POST' });
    SH.list = await api('api/shaders');
    toast(
      t('{name} installed', { name: f?.name || t('Pack') }),
      t('Saved to your shaderpacks folder, so Iris can use it too.'),
    );
    selectPack(r.id);
  } catch (err) {
    toast(t("Couldn't get {name}", { name: f?.name || t('the pack') }), err.message, {
      error: true,
      action: t('Retry'),
      run: () => installPack(slug),
    });
  } finally {
    SH.installing.delete(slug);
    renderShaderBits();
  }
}

let compileTimer = 0;
function setOptions(changes) {
  const id = SH.settings.pack;
  Object.assign(SH.values, changes);
  // Store only what differs from the pack's defaults.
  SH.settings.options[id] = Object.fromEntries(
    SH.schema.filter((o) => SH.values[o.n] !== o.d).map((o) => [o.n, SH.values[o.n]]),
  );
  saveShaderSettings();
  clearTimeout(compileTimer);
  compileTimer = setTimeout(compileShaders, 350);
  renderInspector();
}

function setShaderScene(changes) {
  Object.assign(SH.settings, changes);
  saveShaderSettings();
  if ('scale' in changes) renderIris.last = 0;
  renderInspector();
}

const stripFmt = (s) => String(s).replace(/§./g, '').trim();
const L = (key, fallback) => (SH.lang[key] != null && SH.lang[key] !== '' ? stripFmt(SH.lang[key]) : fallback);
const humanize = (n) =>
  n
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const optLabel = (n) => L(`option.${n}`, humanize(n));
const screenLabel = (n) => L(`screen.${n}`, humanize(n));
function valLabel(n, v) {
  if (v === 'true') return t('On');
  if (v === 'false') return t('Off');
  const named = L(`value.${n}.${v}`, null);
  return named ?? `${L(`prefix.${n}`, '')}${v}${L(`suffix.${n}`, '')}`;
}

function profiles() {
  return Object.keys(SH.props)
    .filter((k) => k.startsWith('profile.'))
    .map((k) => k.slice(8))
    .map((name) => ({ name, label: L(`profile.${name}`, humanize(name)) }));
}
function profileValues(name, depth = 0) {
  const out = {};
  const def = SH.props[`profile.${name}`];
  if (!def || depth > 8) return out;
  for (const t of def.trim().split(/\s+/)) {
    if (!t) continue;
    if (t.startsWith('profile.')) Object.assign(out, profileValues(t.slice(8), depth + 1));
    else if (t.startsWith('!')) out[t.slice(1)] = 'false';
    else if (/[=:]/.test(t)) {
      const i = t.search(/[=:]/);
      out[t.slice(0, i)] = t.slice(i + 1);
    } else out[t] = 'true';
  }
  return out;
}
const sameValue = (n, a, b) =>
  a === b || (SH.byName.get(n)?.t === 'v' && Number(a) === Number(b) && a !== '' && b !== '');
function currentProfile() {
  let best = null,
    size = -1;
  for (const p of profiles()) {
    const vals = Object.entries(profileValues(p.name)).filter(([n]) => SH.byName.has(n) && !(n in SH.locked));
    if (vals.every(([n, v]) => sameValue(n, SH.values[n], v)) && vals.length > size) {
      best = p.name;
      size = vals.length;
    }
  }
  return best;
}
function applyProfile(name) {
  const changes = Object.fromEntries(SH.schema.map((o) => [o.n, o.d]));
  for (const [n, v] of Object.entries(profileValues(name))) {
    const o = SH.byName.get(n);
    if (!o) continue;
    changes[n] = o.t === 'v' ? (o.vals.find((x) => sameValue(n, x, v)) ?? v) : v;
  }
  setOptions(changes);
}

function screenTokens(name) {
  const raw = name ? SH.props[`screen.${name}`] : SH.props.screen;
  return raw == null ? null : raw.trim().split(/\s+/).filter(Boolean);
}
/** Screen entries: sub-screen links and options. `*` means every option no screen lists. */
function screenItems(name) {
  const toks = screenTokens(name);
  if (!toks) return name ? [] : SH.schema.map((o) => ({ opt: o }));
  const out = [];
  for (const t of toks) {
    if (t === '<empty>' || t === '<profile>') continue;
    const m = /^\[(\w+)\]$/.exec(t);
    if (m) {
      if (SH.props[`screen.${m[1]}`] != null) out.push({ screen: m[1] });
      continue;
    }
    if (t === '*') {
      const listed = listedOptions();
      for (const o of SH.schema) if (!listed.has(o.n)) out.push({ opt: o });
      continue;
    }
    const o = SH.byName.get(t);
    if (o) out.push({ opt: o });
  }
  return out;
}
function listedOptions() {
  const s = new Set();
  for (const [k, v] of Object.entries(SH.props))
    if (k === 'screen' || /^screen\.\w+$/.test(k)) for (const t of v.split(/\s+/)) s.add(t);
  return s;
}
/** Where an option lives, for search results: "Lighting › Shadows". */
function optionPath(n) {
  const parents = {};
  for (const [k, v] of Object.entries(SH.props)) {
    const m = /^screen\.(\w+)$/.exec(k);
    if (m)
      for (const t of v.split(/\s+/)) {
        const sub = /^\[(\w+)\]$/.exec(t);
        parents[sub ? `[${sub[1]}` : t] ??= m[1];
      }
  }
  const path = [];
  let cur = parents[n];
  for (let i = 0; cur && i < 6; i++) {
    path.unshift(screenLabel(cur));
    cur = parents[`[${cur}`];
  }
  return path.join(' › ');
}

function optRow(o, showPath) {
  const v = SH.values[o.n] ?? o.d;
  if (o.n in SH.locked) {
    // The pack itself switches this off where it can't work (here: no compute shaders or image storage in WebGL).
    return `<div class="opt locked"><span class="opt-text"><span class="opt-label" title="${esc(o.n)}">${esc(optLabel(o.n))}</span><span class="opt-sub">${t('Not available in the browser')}</span></span><span class="opt-static">${esc(valLabel(o.n, SH.locked[o.n]))}</span></div>`;
  }
  const label = optLabel(o.n);
  let comment = L(`option.${o.n}.comment`, o.c || '');
  if (comment.replace(/[.\s]+$/, '').toLowerCase() === label.toLowerCase()) comment = ''; // a comment that only repeats the label
  const mod = v !== o.d;
  const sub = showPath ? optionPath(o.n) : comment;
  let ctl;
  if (o.t === 'b')
    ctl = `<button type="button" class="switch" role="switch" aria-checked="${v === 'true'}" aria-label="${esc(label)}" data-opt-toggle="${esc(o.n)}"></button>`;
  else if (o.vals.length <= 1) ctl = `<span class="opt-static">${esc(valLabel(o.n, v))}</span>`;
  else if (SH.sliders.has(o.n)) {
    const i = Math.max(0, o.vals.indexOf(v));
    ctl = `<span class="opt-range"><input type="range" min="0" max="${o.vals.length - 1}" value="${i}" step="1" aria-label="${esc(label)}" aria-valuetext="${esc(valLabel(o.n, v))}" data-opt-range="${esc(o.n)}"><output>${esc(valLabel(o.n, v))}</output></span>`;
  } else
    ctl = `<select class="opt-select" aria-label="${esc(label)}" data-opt-select="${esc(o.n)}">${o.vals.map((x) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(valLabel(o.n, x))}</option>`).join('')}</select>`;
  const reset = mod
    ? `<button type="button" class="opt-reset" data-opt-reset="${esc(o.n)}" aria-label="${t('Reset {name}', { name: esc(label) })}" data-tip="${t('Reset to {value}', { value: esc(valLabel(o.n, o.d)) })}">${ICON.retry}</button>`
    : '';
  return `<div class="opt${mod ? ' mod' : ''}${SH.sliders.has(o.n) && o.vals.length > 1 ? ' wide' : ''}">
    <span class="opt-text"><span class="opt-label" title="${esc(o.n)}">${esc(label)}</span>${sub ? `<span class="opt-sub">${esc(sub)}</span>` : ''}</span>${reset}${ctl}</div>`;
}

function timeLabel(time) {
  const h = Math.floor((time / 1000 + 6) % 24),
    m = Math.floor(((time % 1000) / 1000) * 60);
  const part =
    time < 1000 || time >= 23000
      ? t('Sunrise')
      : time < 5000
        ? t('Morning')
        : time < 7000
          ? t('Noon')
          : time < 11500
            ? t('Afternoon')
            : time < 13000
              ? t('Sunset')
              : t('Night');
  return `${h}:${String(m).padStart(2, '0')} · ${part}`;
}

function renderShaders() {
  let h = '';
  const st = SH.settings,
    packs = SH.list?.packs || [];
  const name = st.pack ? packName(st.pack) : '';
  let lead;
  if (!iris)
    lead = `<span class="sh-bad">${t("This browser can't run shader packs. It needs WebGL 2 with floating-point render targets.")}</span>`;
  else if (!lightFits())
    lead = `<span class="sh-bad">${t('Shader packs work on builds of up to {n} blocks with the air.', { n: fmt.format(LIGHT_MAX) })}</span>`;
  else if (!st.pack) lead = t('Pick a pack below. It runs right here in the page, using the same packs as Iris.');
  else if (SH.status === 'compiling')
    lead = `<span class="spinner xs"></span>${t('Compiling {name}…', { name: esc(name) })}`;
  else if (SH.status === 'error')
    lead = `<span class="sh-bad">${esc(SH.error)}</span>${iris.lost ? '' : ` <button type="button" class="link" data-sh="retry">${ICON.retry}${t('Try again')}</button>`}`;
  else if (SH.status === 'ready') {
    lead = t(st.enabled ? 'Running <b>{name}</b>.' : '<b>{name}</b> is ready. Turn shaders on to see it.', {
      name: esc(name),
    });
    if (SH.errors.length)
      lead += ` <button type="button" class="link warn" data-sh="problems">${t('{n} effects unavailable', { n: SH.errors.length })}</button>`;
  } else lead = t('<b>{name}</b> is selected.', { name: esc(name) });
  h += `<section class="panel"><div class="panel-head"><h3>${t('Shaders')}</h3><button type="button" class="switch" role="switch" aria-checked="${!!st.enabled}" aria-label="${t('Use shaders')}" data-sh="toggle" ${iris ? '' : 'disabled'} data-tip="${t('Shaders')}" data-key="V"></button></div>
    <p class="sh-lead">${lead}</p></section>`;

  h += `<section class="panel"><div class="panel-head"><h3>${t('Your packs')}</h3><button type="button" class="link" data-sh="folder" data-tip="${esc(SH.list?.dir || '')}">${ICON.folder}${t('Open folder')}</button></div>`;
  h += packs.length
    ? `<div class="packs" role="radiogroup" aria-label="${t('Shader pack')}">${packs.map((p) => `<button type="button" class="pack" role="radio" aria-checked="${p.id === st.pack}" data-pack="${esc(p.id)}" ${iris ? '' : 'disabled'}><span class="pack-dot"></span><span class="pack-name">${esc(p.name)}</span>${p.id === st.pack && SH.status === 'compiling' ? '<span class="spinner xs"></span>' : ''}</button>`).join('')}</div>`
    : `<div class="nav-empty">${t('No packs yet. Get a popular one below, or put .zip packs in your shaderpacks folder.')}</div>`;
  h += '</section>';

  const have = new Set(packs.map((p) => p.slug).filter(Boolean));
  const feat = (SH.featured?.list || SH.list?.featured || []).filter((f) => !have.has(f.slug));
  if (feat.length) {
    // Collapsed once you have packs, so the pack's settings stay close to the top.
    const head = `<h3>${t(packs.length ? 'Get more packs' : 'Popular packs')}</h3><span class="row-meta">${t(SH.featured?.offline ? 'Modrinth is unreachable' : 'From Modrinth')}</span>`;
    h += packs.length
      ? `<section class="panel"><details class="more"${SH.moreOpen ? ' open' : ''}><summary class="panel-head">${head}</summary><div class="feats">`
      : `<section class="panel"><div class="panel-head">${head}</div><div class="feats">`;
    for (const f of feat) {
      const busy = SH.installing.has(f.slug);
      const dl = f.downloads
        ? t('{n} downloads', { n: new Intl.NumberFormat(lang, { notation: 'compact' }).format(f.downloads) })
        : '';
      h += `<div class="feat">${f.icon ? `<img alt="" src="${esc(f.icon)}" loading="lazy">` : `<span class="feat-icon">${ICON.sparkle}</span>`}
        <span class="feat-main"><span class="feat-name">${esc(f.name)}</span><span class="feat-sub">${esc(f.author)}${dl ? ` · ${dl}` : ''}</span></span>
        <button type="button" class="btn sm" data-install="${esc(f.slug)}" ${busy || !iris ? 'disabled' : ''}>${busy ? `<span class="spinner xs"></span>${t('Getting…')}` : `${ICON.download}${t('Get')}`}</button></div>`;
    }
    h += packs.length ? '</div></details></section>' : '</div></section>';
  }

  if (st.pack && SH.status !== 'error' && iris) {
    h += `<section class="panel"><div class="panel-head"><h3>${t('Scene')}</h3></div>
      <div class="sh-field"><span>${t('Time of day')}</span><output id="sh-time-out">${esc(timeLabel(st.time))}</output></div>
      <div class="sh-time">${ICON.sun}<input type="range" id="sh-time" min="0" max="23900" step="100" value="${st.time}" aria-label="${t('Time of day')}" aria-valuetext="${esc(timeLabel(st.time))}">${ICON.moon}</div>
      <div class="sh-field"><span>${t('Weather')}</span><span class="seg flat" role="radiogroup" aria-label="${t('Weather')}">${[
        [0, t('Clear')],
        [1, t('Rain')],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" role="radio" aria-checked="${st.rain === v}" data-rain="${v}">${l}</button>`,
        )
        .join('')}</span></div>
      <div class="sh-field"><span>${t('Resolution')}</span><span class="seg flat" role="radiogroup" aria-label="${t('Resolution')}">${[
        [0.5, '50%'],
        [0.75, '75%'],
        [1, '100%'],
      ]
        .map(
          ([v, l]) =>
            `<button type="button" role="radio" aria-checked="${st.scale === v}" data-scale="${v}">${l}</button>`,
        )
        .join('')}</span></div>
    </section>`;
  }

  if (st.pack && SH.schema.length) {
    const modified = SH.schema.filter((o) => SH.values[o.n] !== o.d).length;
    const profs = profiles();
    const cur = profs.length ? currentProfile() : null;
    h += `<section class="panel"><div class="panel-head"><h3>${t('Pack settings')}</h3>${modified ? `<button type="button" class="link" data-sh="reset" data-tip="${esc(t("Back to the pack's defaults"))}">${ICON.retry}${t('Reset {n}', { n: modified })}</button>` : ''}</div>`;
    if (profs.length > 5) {
      h += `<div class="sh-field"><span>${t('Profile')}</span><select class="opt-select" id="sh-profile" aria-label="${t('Profile')}">${cur ? '' : `<option value="" selected>${t('Custom')}</option>`}${profs.map((p) => `<option value="${esc(p.name)}"${p.name === cur ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>`;
    } else if (profs.length) {
      h += `<div class="sh-field"><span>${t('Profile')}</span>${cur ? '' : `<span class="chip">${t('Custom')}</span>`}</div>
        <div class="seg flat profiles" role="radiogroup" aria-label="${t('Profile')}">${profs.map((p) => `<button type="button" role="radio" aria-checked="${p.name === cur}" data-profile="${esc(p.name)}">${esc(p.label)}</button>`).join('')}</div>`;
    }
    h += `<div class="mat-tools"><input class="mat-filter" id="sh-search" type="search" placeholder="${t('Search {n} settings', { n: SH.schema.length })}" value="${esc(SH.query)}" aria-label="${t('Search pack settings')}"></div>`;
    const q = SH.query.trim().toLowerCase();
    if (q) {
      const hits = SH.schema.filter((o) =>
        `${optLabel(o.n)} ${o.n} ${L(`option.${o.n}.comment`, '')}`.toLowerCase().includes(q),
      );
      h += hits.length
        ? `<div class="opts">${hits
            .slice(0, 60)
            .map((o) => optRow(o, true))
            .join(
              '',
            )}</div>${hits.length > 60 ? `<div class="mats-more">${t('{n} more. Keep typing to narrow it down.', { n: hits.length - 60 })}</div>` : ''}`
        : `<div class="mats-more">${t('No settings match.')}</div>`;
    } else {
      const path = SH.screen;
      if (path.length) {
        h += `<nav class="sh-crumbs" aria-label="${t('Settings screens')}"><button type="button" class="link" data-screen-up="0">${ICON.back}${t('All')}</button>${path.map((s, i) => `<span class="sep">›</span>${i === path.length - 1 ? `<b>${esc(screenLabel(s))}</b>` : `<button type="button" class="link" data-screen-up="${i + 1}">${esc(screenLabel(s))}</button>`}`).join('')}</nav>`;
      }
      const items = screenItems(path[path.length - 1] || '');
      h += `<div class="opts">${
        items
          .map((it) =>
            it.screen
              ? `<button type="button" class="opt opt-link" data-screen="${esc(it.screen)}"><span class="opt-text"><span class="opt-label">${esc(screenLabel(it.screen))}</span>${L(`screen.${it.screen}.comment`, '') ? `<span class="opt-sub">${esc(L(`screen.${it.screen}.comment`, ''))}</span>` : ''}</span>${ICON.chevron}</button>`
              : optRow(it.opt, false),
          )
          .join('') || `<div class="mats-more">${t('This screen is empty.')}</div>`
      }</div>`;
    }
    h += '</section>';
  }

  if (SH.errors.length && SH.status === 'ready') {
    h += `<section class="panel" id="sh-problems"><div class="panel-head"><h3>${t('Unavailable in the browser')}</h3><span class="row-meta">${SH.errors.length}</span></div>
      <p class="sh-lead">${t('The pack still runs without these parts of it. Usually that means a missing effect, like colored lighting.')}</p>
      <div class="problems">${SH.errors.map((e) => `<div class="problem"><code>${esc(e.program)}</code><span>${esc(e.message)}</span></div>`).join('')}</div></section>`;
  }
  return h;
}

function shaderClick(el) {
  const sh = el.closest('[data-sh]')?.dataset.sh;
  if (sh === 'toggle') {
    setShaderEnabled(!SH.settings.enabled);
    return true;
  }
  if (sh === 'retry') {
    compileShaders();
    return true;
  }
  if (sh === 'folder') {
    api('api/shaders/open-folder', { method: 'POST' }).catch((e) =>
      toast(t("Couldn't open the folder"), e.message, { error: true }),
    );
    return true;
  }
  if (sh === 'reset') {
    setOptions(Object.fromEntries(SH.schema.map((o) => [o.n, o.d])));
    toast(t('Pack settings reset'), t('Back to the defaults.'));
    return true;
  }
  if (sh === 'problems') {
    $('sh-problems')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }
  const pack = el.closest('[data-pack]')?.dataset.pack;
  if (pack) {
    selectPack(pack);
    return true;
  }
  const inst = el.closest('[data-install]')?.dataset.install;
  if (inst) {
    installPack(inst);
    return true;
  }
  const rain = el.closest('[data-rain]')?.dataset.rain;
  if (rain != null) {
    setShaderScene({ rain: +rain });
    return true;
  }
  const scale = el.closest('[data-scale]')?.dataset.scale;
  if (scale != null) {
    setShaderScene({ scale: +scale });
    return true;
  }
  const prof = el.closest('[data-profile]')?.dataset.profile;
  if (prof) {
    applyProfile(prof);
    return true;
  }
  const scr = el.closest('[data-screen]')?.dataset.screen;
  if (scr) {
    SH.screen = [...SH.screen, scr];
    renderInspector();
    $('inspector').querySelector('.sh-crumbs .link')?.focus();
    return true;
  }
  const up = el.closest('[data-screen-up]')?.dataset.screenUp;
  if (up != null) {
    SH.screen = SH.screen.slice(0, +up);
    renderInspector();
    return true;
  }
  const tog = el.closest('[data-opt-toggle]')?.dataset.optToggle;
  if (tog) {
    setOptions({ [tog]: SH.values[tog] === 'true' ? 'false' : 'true' });
    return true;
  }
  const rs = el.closest('[data-opt-reset]')?.dataset.optReset;
  if (rs) {
    setOptions({ [rs]: SH.byName.get(rs).d });
    return true;
  }
  return false;
}

function shaderChange(t) {
  if (t.dataset.optSelect) setOptions({ [t.dataset.optSelect]: t.value });
  if (t.dataset.optRange) setOptions({ [t.dataset.optRange]: SH.byName.get(t.dataset.optRange).vals[+t.value] });
  if (t.id === 'sh-time') setShaderScene({ time: +t.value });
  if (t.id === 'sh-profile' && t.value) applyProfile(t.value);
}

function shaderInput(t) {
  if (t.id === 'sh-search') {
    SH.query = t.value;
    renderInspector();
    return;
  }
  if (t.id === 'sh-time') {
    SH.settings.time = +t.value; // live while dragging; saved on change
    const l = timeLabel(+t.value);
    $('sh-time-out').textContent = l;
    t.setAttribute('aria-valuetext', l);
  }
  if (t.dataset.optRange) {
    const n = t.dataset.optRange,
      l = valLabel(n, SH.byName.get(n).vals[+t.value]);
    t.nextElementSibling.textContent = l;
    t.setAttribute('aria-valuetext', l);
  }
}

const COMMANDS = () => {
  const has = !!S.data,
    st = !!S.status;
  const changing = steppingChanges();
  const pl = S.desc?.type === 'placement' ? S.api?.placements?.find((p) => p.id === S.desc.id) : null;
  return [
    has && { title: t('Fit to view'), key: 'F', icon: ICON.fit, run: fit },
    has && { title: t('Reload view'), key: 'R', icon: ICON.retry, run: () => open(S.desc, { force: true }) },
    has && { title: t('Save screenshot'), key: 'S', icon: ICON.camera, run: screenshot },
    has && canCopyImage && { title: t('Copy screenshot'), key: `${SHIFT} S`, icon: ICON.copy, run: copyScreenshot },
    has && VIDEO && { title: t('Record video: turntable'), icon: ICON.video, run: () => record('turntable') },
    has && VIDEO && { title: t('Record video: build timelapse'), icon: ICON.video, run: () => record('timelapse') },
    has && !EXPORT && { title: t('Export as web page'), icon: ICON.page, run: openExport },
    has && { title: t('Measure'), key: 'M', icon: ICON.ruler, run: toggleMeasure },
    has && {
      title: t(camera === ortho ? 'Perspective view' : 'Blueprint view'),
      key: 'B',
      icon: ICON.layers,
      run: () => setBlueprint(camera === persp && S.preset),
    },
    ...(has
      ? Object.keys(PRESETS).map((p) => ({
          title: t('Blueprint: {side}', { side: t(SIDES[p]) }),
          icon: ICON.layers,
          run: () => setBlueprint(p),
        }))
      : []),
    has && { title: t('Layers: show all'), key: 'L', icon: ICON.layers, run: () => setLayer('all') },
    has && { title: t('Layers: up to current layer'), icon: ICON.layers, run: () => setLayer('below') },
    has && { title: t('Layers: single layer'), icon: ICON.layers, run: () => setLayer('single') },
    has && { title: t('Layers: survival build order'), icon: ICON.layers, run: () => setLayer('order') },
    st && { title: t('Show all blocks'), key: '1', icon: ICON.filter, run: () => setFilter('all') },
    st && { title: t('Show remaining blocks'), key: '2', icon: ICON.filter, run: () => setFilter('remaining') },
    st && { title: t('Show problems only'), key: '3', icon: ICON.filter, run: () => setFilter('problems') },
    changing && { title: t('Next change'), key: 'N', icon: ICON.eye, run: () => stepChange(1) },
    changing && { title: t('Previous change'), key: `${SHIFT} N`, icon: ICON.eye, run: () => stepChange(-1) },
    st &&
      walkList().length > 0 && {
        title: t('Next problem'),
        key: changing ? '' : 'N',
        icon: ICON.alert,
        run: () => walk(1),
      },
    st &&
      walkList().length > 0 && {
        title: t('Previous problem'),
        key: changing ? '' : `${SHIFT} N`,
        icon: ICON.alert,
        run: () => walk(-1),
      },
    st && {
      title: t(S.ghosts ? 'Hide missing-block ghosts' : 'Show missing-block ghosts'),
      key: 'G',
      icon: ICON.eye,
      run: toggleGhosts,
    },
    openLook() && !infoOnly() && { title: t('Use my Minecraft textures'), icon: ICON.folder, run: openLookDialog },
    has && { title: t('Copy material list'), icon: ICON.copy, run: copyMaterials },
    has &&
      iris &&
      !noShaders() && {
        title: t(SH.settings.enabled ? 'Turn shaders off' : 'Turn shaders on'),
        key: 'V',
        icon: ICON.sparkle,
        run: () => setShaderEnabled(!SH.settings.enabled),
      },
    has && !noShaders() && { title: t('Open shader settings'), icon: ICON.sparkle, run: openShaderTab },
    ...(has && iris
      ? (SH.list?.packs || [])
          .filter((p) => p.id !== SH.settings.pack || !SH.settings.enabled)
          .map((p) => ({
            title: t('Use shader pack: {name}', { name: p.name }),
            icon: ICON.sparkle,
            run: () => selectPack(p.id),
          }))
      : []),
    ...(has && SH.settings.enabled
      ? [
          [t('Sunrise'), 0],
          [t('Noon'), 6000],
          [t('Sunset'), 12000],
          [t('Midnight'), 18000],
        ].map(([l, time]) => ({
          title: t('Shader time: {time}', { time: l }),
          icon: ICON.sun,
          run: () => setShaderScene({ time }),
        }))
      : []),
    ...(has && SH.status === 'ready'
      ? profiles().map((p) => ({
          title: t('Shader profile: {name}', { name: p.label }),
          icon: ICON.sparkle,
          run: () => applyProfile(p.name),
        }))
      : []),
    pl &&
      S.api.serverMod &&
      !readOnly && {
        title: t(pl.sharedId ? 'Update shared copy' : 'Share this placement to the server'),
        icon: ICON.share,
        run: () => sharePlacement(pl.id),
      },
    pl?.sharedId &&
      !readOnly && {
        title: t('Stop sharing this placement'),
        icon: ICON.stop,
        run: () => unshare(pl.sharedId, pl.id),
      },
    S.desc &&
      canPopOut && {
        title: t('Open in new window'),
        key: `${MOD} N`,
        icon: ICON.window,
        run: () => openInNewWindow(S.desc),
      },
    { title: t('Toggle sidebar'), key: `${MOD} B`, icon: ICON.sidebar, run: () => toggle('sidebar') },
    { title: t('Toggle details panel'), key: 'I', icon: ICON.panel, run: () => toggle('inspector') },
    { title: t('Settings'), icon: ICON.settings, run: () => openSettings() },
    {
      icon: document.documentElement.dataset.theme === 'light' ? ICON.moon : ICON.sun,
      title: t(
        document.documentElement.dataset.theme === 'light'
          ? 'Switch theme: dark'
          : document.documentElement.dataset.theme === 'dark'
            ? 'Switch theme: system'
            : 'Switch theme: light',
      ),
      run: cycleTheme,
    },
    // Each language by its own name, with the name in the current language below, so either finds it.
    ...Object.entries(LANGS)
      .filter(([code]) => code !== lang)
      .map(([code, name]) => ({
        title: t('Language: {name}', { name }),
        sub: langNames?.of(code),
        icon: ICON.globe,
        run: () => setLang(code),
      })),
  ].filter(Boolean);
};

const langNames = (() => {
  try {
    return new Intl.DisplayNames(lang, { type: 'language' });
  } catch {
    return null;
  }
})();
function setLang(code) {
  try {
    if (demoLanguage()) history.replaceState(null, '', pageUrl(code) + location.hash);
    else localStorage.setItem('litweb.lang', code);
  } catch {}
  applyLanguage();
}

function canReloadWindow() {
  return !studio && !lists.hasPending() && canReload(S);
}

function syncLangButton() {
  if (!$('lang-pending').hidden) $('reload-lang').disabled = !canReloadWindow();
}

let languageNotice;
function applyLanguage() {
  const code = pickLanguage();
  languageNotice?.remove();
  $('set-lang').value = code;
  $('lang-help').hidden = code !== lang;
  $('lang-pending').hidden = code === lang;
  if (code === lang) return;
  if (canReloadWindow()) return location.reload();
  $('reload-lang').disabled = true;
  if (!$('settings').open)
    languageNotice = toast(t('Language: {name}', { name: LANGS[code] }), $('lang-wait').textContent, {
      icon: ICON.globe,
      action: t('Settings'),
      run: () => openSettings(),
      sticky: true,
    });
}

function paletteItems(q) {
  if (picking) return swapItems(q.toLowerCase());
  if (studio)
    return studio
      .commands()
      .filter((it) =>
        it.material
          ? matches(it.material, q.toLowerCase())
          : `${it.title} ${it.sub || ''}`.toLowerCase().includes(q.toLowerCase()),
      )
      .map((it) => ({ ...it, group: t('Commands'), icon: ICON.cmd }));
  const a = S.api;
  const items = [];
  if (isLive()) {
    if (a.selection)
      items.push({
        group: t('Views'),
        icon: ICON.selection,
        title: a.selection.name,
        sub: `${t('Selection')} · ${dims(boxSize(a.selection.boxes))}`,
        desc: { type: 'selection' },
      });
    for (const p of a.placements || [])
      items.push({
        group: t('Views'),
        icon: ICON.placement,
        title: p.name,
        sub: `${t('Your placement')} · ${dims(boxSize(p.boxes))}`,
        desc: { type: 'placement', id: p.id },
      });
  }
  for (const s of sharedList())
    items.push({
      group: t('Views'),
      icon: ICON.shared,
      title: s.name,
      sub: `${s.mine ? t('Shared by you') : t('Shared by {name}', { name: s.ownerName })} · ${dims(s.size)}`,
      desc: { type: 'shared', id: s.id },
    });
  for (const s of serverList())
    if (s.key !== viewServer())
      items.push({
        group: t('Servers'),
        icon: ICON.server,
        title: t('Switch to {name}', { name: s.name }),
        sub: s.live ? serverStatus(S, t, lang) : `${t('Saved copy')} · ${ago(s.seen)}`,
        run: () => pickServer(s.key),
      });
  for (const c of COMMANDS()) items.push({ group: t('Commands'), icon: ICON.cmd, ...c });
  for (const it of items) if (it.desc) it.run = () => open(it.desc);
  if (!q) return items;
  const ql = q.toLowerCase();
  return items
    .map((it) => ({ it, s: score(ql, `${it.title} ${it.sub || ''}`.toLowerCase()) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .map((x) => x.it);
}
function score(q, text) {
  if (text.includes(q)) return 100 - text.indexOf(q);
  let i = 0;
  for (const ch of text) if (ch === q[i]) i++;
  return i === q.length ? 10 : 0;
}

let palSel = 0,
  palItems = [],
  palReturn = null;
function openPalette(q, pick = null) {
  picking = pick;
  palReturn = document.activeElement;
  if (studio) {
    $('app').inert = true;
    $('pal-new-window').hidden = true;
  }
  $('palette').hidden = false;
  const input = $('palette-input');
  input.value = q;
  const label = picking ? t('Replace {block} with…', { block: nameOf(picking.from) }) : t('Search views and commands…');
  input.placeholder = label;
  input.setAttribute('aria-label', label);
  palSel = 0;
  renderPalette();
  input.focus();
}
function closePalette() {
  $('palette').hidden = true;
  if (studio) {
    $('app').inert = false;
    $('pal-new-window').hidden = !canPopOut;
  }
  const swap = studio ? null : picking && $('inspector').querySelector(`[data-swap="${picking.from}"]`);
  picking = null;
  studio?.render();
  swap?.previousElementSibling.focus(); // the button only shows while its row has the focus
  const restore =
    studio && !palReturn?.isConnected
      ? document.querySelector(`#st-panel [data-action="${palReturn?.dataset.action}"]`) || canvas
      : palReturn;
  (swap || restore)?.focus?.();
}
/** Runs a palette row. ⌘/Ctrl with Enter or a click shows a view in a new window instead, in the desktop app. */
function runPalette(it, e) {
  if (studio) parentSearch = picking ? null : { query: $('palette-input').value, index: palItems.indexOf(it) };
  closePalette();
  if (it?.desc && popKey(e)) openInNewWindow(it.desc);
  else it?.run();
  parentSearch = null;
}
function renderPalette() {
  palItems = paletteItems($('palette-input').value.trim());
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  let h = '',
    group = '';
  palItems.forEach((it, i) => {
    if (it.group !== group) {
      group = it.group;
      h += `<div class="pal-group">${group}</div>`;
    }
    h += `<button type="button" class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === palSel}">
      <span class="row-icon">${it.icon}</span><span class="row-main"><span class="row-title">${esc(it.title)}</span>${it.sub ? `<span class="row-sub">${esc(it.sub)}</span>` : ''}</span>
      ${it.key ? `<kbd class="kbd">${it.key}</kbd>` : ''}</button>`;
  });
  $('palette-list').innerHTML = h || `<div class="pal-empty">${t('No results')}</div>`;
  $('palette-input').setAttribute('aria-activedescendant', palItems.length ? `pal-${palSel}` : '');
  document.getElementById(`pal-${palSel}`)?.scrollIntoView({ block: 'nearest' });
}
$('palette-input').addEventListener('input', () => {
  palSel = 0;
  renderPalette();
});
$('palette-input').addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % Math.max(1, palItems.length);
    renderPalette();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runPalette(palItems[palSel], e);
  }
});
$('palette-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) runPalette(palItems[+b.dataset.i], e);
});
$('palette-list').addEventListener('mousemove', (e) => {
  const b = e.target.closest('[data-i]');
  if (b && +b.dataset.i !== palSel) {
    palSel = +b.dataset.i;
    renderPalette();
  }
});
$('palette').addEventListener('mousedown', (e) => {
  if (e.target.id === 'palette') closePalette();
});

function setTheme(theme) {
  const r = document.documentElement;
  if (theme) r.dataset.theme = theme;
  else delete r.dataset.theme;
  try {
    localStorage.setItem('litweb.theme', theme);
  } catch {}
  window.litescape?.setTheme?.(theme); // the desktop app's other windows and title bar follow it; older apps lack setTheme
  applyTheme();
}
function cycleTheme() {
  const theme = document.documentElement.dataset.theme;
  setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? '' : 'light');
}

// Keys stay as they are on the keyboard; labels are translated.
const KEYS = [
  [
    t('View'),
    [
      [t('Fit to view'), 'F'],
      [t('Reload view'), 'R'],
      [t('Save screenshot'), 'S'],
      ...(canCopyImage ? [[t('Copy screenshot'), SHIFT, 'S']] : []),
      [t('Shaders on or off'), 'V'],
      [t('Perspective or blueprint view'), 'B'],
      [t('Missing-block ghosts'), 'G'],
      [t('Measure'), 'M'],
    ],
  ],
  [
    t('Layers'),
    [
      [t('Next layer mode'), 'L'],
      [t('Layer up or down'), '↑', '↓'],
      [t('Order: previous or next stage'), '↑', '↓'],
    ],
  ],
  [
    t('Blocks'),
    [
      [t('Show all blocks'), '1'],
      [t('Show remaining blocks'), '2'],
      [t('Show problems only'), '3'],
      [t('Next problem'), 'N'],
      [t('Previous problem'), SHIFT, 'N'],
    ],
  ],
  [
    t('App'),
    [
      [t('Search views and commands'), MOD, 'K'],
      [t('Command palette'), '?'],
      [t('Sidebar'), MOD, 'B'],
      [t('Details panel'), 'I'],
      // The browser's own keys; the desktop app adds the same ones.
      [t('Back or forward between views'), ...(isMac ? [`${MOD} [`, `${MOD} ]`] : ['Alt ←', 'Alt →'])],
    ],
  ],
  [
    t('Mouse'),
    [
      [t('Orbit'), t('Drag')],
      [t('Pan'), t('Right-drag')],
      [t('Zoom'), t('Scroll')],
      [t('Back or forward between views'), t('Side buttons')],
    ],
  ],
]
  // Without a game there are no shaders and no build progress, and an exported page has one view: these keys do nothing.
  .map(([group, rows]) => [
    group,
    rows.filter(
      ([label, ...keys]) =>
        !NO_GAME ||
        (((FILES && !FILES.single) || label !== t('Back or forward between views')) &&
          !keys.some((k) => ['V', 'G', '1', '2', '3', 'N'].includes(k))),
    ),
  ])
  .filter(([, rows]) => rows.length);
$('set-keys').innerHTML = KEYS.map(
  ([group, rows]) =>
    `<h3>${group}</h3><div class="set-card">${rows
      .map(
        ([label, ...keys]) =>
          `<div class="set-row${label === t('Shaders on or off') ? ' shaders-key' : ''}"><div class="set-text"><span>${label}</span></div><span class="set-keys">${keys.map((k) => `<kbd class="kbd">${k}</kbd>`).join('')}</span></div>`,
      )
      .join('')}</div>`,
).join('');

$('set-lang').innerHTML = Object.entries(LANGS)
  .map(([code, name]) => `<option value="${code}"${code === lang ? ' selected' : ''}>${name}</option>`)
  .join('');
$('set-lang').addEventListener('change', (e) => setLang(e.target.value));
$('reload-lang').addEventListener('click', applyLanguage);

function syncSettings() {
  syncLangButton();
  const theme = document.documentElement.dataset.theme || '';
  for (const r of document.querySelectorAll('[name=scheme]')) r.checked = r.value === theme;
  const app = $('app').classList;
  $('set-sidebar').setAttribute('aria-checked', String(!app.contains('no-sidebar')));
  $('set-have-need').setAttribute('aria-checked', String(S.haveNeed));
  $('set-details').setAttribute('aria-checked', String(!app.contains('no-inspector')));
  const n = S.hidden.size + denied().length;
  $('set-hidden-n').textContent = n
    ? t('{n} views are hidden from the sidebar, across your servers.', { n })
    : t('Nothing is hidden. Hide a view from its menu in the sidebar.');
  $('set-unhide').disabled = !n;
  $('set-shaders').disabled = $('app').classList.contains('idle'); // no view open, so no details panel
  $('set-version').textContent = S.api?.version || '';
  $('set-about').hidden = !S.api?.version; // only the mod knows its version
  const perm = NOTIFY ? Notification.permission : 'none';
  for (const sw of document.querySelectorAll('[data-notify]')) {
    sw.setAttribute('aria-checked', String(wants(sw.dataset.notify)));
    sw.disabled = !NOTIFY;
  }
  $('set-notify-note').textContent =
    perm === 'none'
      ? t("This browser can't show notifications.")
      : perm === 'denied'
        ? t('Your browser blocks notifications from this page. Allow them in its site settings, then turn one on.')
        : t("They show only while you're in another window. Click one to open that view.");
}
function settingsPage(page) {
  for (const b of $('settings').querySelectorAll('.set-nav [data-page]')) {
    if (b.dataset.page === page) {
      b.setAttribute('aria-current', 'page');
      $('set-page').textContent = b.textContent.trim();
    } else b.removeAttribute('aria-current');
  }
  for (const sec of $('set-body').children) sec.hidden = sec.dataset.page !== page;
  $('set-body').scrollTop = 0;
}

let phone = null; // the last /api/phone; null where there is none (a phone, the desktop app's own viewer, the demo)
let qrFor = '';
async function syncPhone(change) {
  // One change at a time, so a quick second click can't turn access back on after Off.
  if (change) $('set-phone').disabled = $('set-phone-keep').disabled = true;
  try {
    phone = await api(`api/phone${change ? `?${change}` : ''}`, change ? { method: 'POST' } : undefined);
  } catch (err) {
    if (change) toast(t("Couldn't change phone access"), err.message, { error: true });
    else phone = null;
  } finally {
    if (change) $('set-phone').disabled = $('set-phone-keep').disabled = false;
  }
  renderPhone();
}
function renderPhone() {
  $('set-nav-phone').hidden = !phone || readOnly;
  if (!phone) return;
  $('set-phone').setAttribute('aria-checked', String(phone.on));
  $('set-phone-keep-row').hidden = !phone.on;
  $('set-phone-keep').setAttribute('aria-checked', String(!!phone.keep));
  $('set-phone-stopped').hidden = phone.on || phone.stopped !== 'guesses';
  $('set-phone-on').hidden = !phone.on;
  if (!phone.on) return;
  if (qrFor !== phone.url) {
    qrFor = phone.url;
    $('set-phone-qr').innerHTML = qrSvg(phone.url);
    $('set-phone-how').innerHTML = t(
      "It opens <b>{address}</b> in the phone's browser. Anyone who scans it can look until you turn access off.",
      { address: esc(phone.address) },
    );
  }
  $('set-phone-devices').innerHTML = phone.devices.length
    ? phone.devices
        .map(
          (d) =>
            `<div class="set-row"><div class="set-text"><span>${esc(d.address)}</span><p>${t('Last seen {when}', { when: ago(d.seen) })}</p></div></div>`,
        )
        .join('')
    : `<div class="set-row"><div class="set-text"><p>${t('No device has scanned the code yet.')}</p></div></div>`;
}
/** Black on white with a four-module margin in both themes, which is what phone cameras read best. */
function qrSvg(text) {
  const m = qr(text);
  const n = m.length + 8;
  let d = '';
  m.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    });
  });
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="${t('QR code for pairing a phone')}"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
$('set-phone').addEventListener('click', () => syncPhone(`on=${!phone?.on}`));
$('set-phone-keep').addEventListener('click', () => syncPhone(`on=true&keep=${!phone?.keep}`));
syncPhone();

// A native <dialog>: showModal() makes the page behind it inert, and Esc closes it.
function openSettings(page = 'general') {
  settingsPage(page);
  syncSettings();
  $('settings').showModal();
  $('settings').querySelector('[aria-current="page"]').focus();
}
$('open-settings').addEventListener('click', () => openSettings());
$('close-settings').addEventListener('click', () => $('settings').close());
$('settings').addEventListener('click', (e) => {
  if (e.target.id === 'settings') $('settings').close(); // a click on the backdrop
  const nav = e.target.closest('.set-nav [data-page]');
  if (nav) settingsPage(nav.dataset.page);
});
$('settings').addEventListener('change', (e) => {
  if (e.target.name === 'scheme') setTheme(e.target.value);
});
$('set-sidebar').addEventListener('click', () => {
  toggle('sidebar');
  syncSettings();
});
$('set-details').addEventListener('click', () => {
  toggle('inspector');
  syncSettings();
});
$('set-have-need').addEventListener('click', () => {
  S.haveNeed = !S.haveNeed;
  try {
    localStorage.setItem('litweb.haveNeed', S.haveNeed ? '1' : '0');
  } catch {}
  syncSettings();
  renderInspector();
});
$('set-unhide').addEventListener('click', () => {
  S.hidden.clear();
  for (const s of denied()) answer(s.id, true);
  try {
    localStorage.setItem('litweb.hidden', '[]');
  } catch {}
  renderNav();
  syncSettings();
  $('settings').querySelector('[aria-current="page"]').focus(); // the button it was on is disabled now
  toast(t('Hidden views are back'), t('They show in the sidebar again.'));
});
for (const sw of document.querySelectorAll('[data-notify]'))
  sw.addEventListener('click', async () => {
    const kind = sw.dataset.notify;
    const on = !wants(kind);
    // The browser asks the player the first time; a refusal leaves the switch off and the note says why.
    if (on && Notification.permission !== 'granted') await Notification.requestPermission();
    if (on && Notification.permission !== 'granted') return syncSettings();
    notifyOn[kind] = on;
    try {
      localStorage.setItem('litweb.notify', JSON.stringify(notifyOn));
    } catch {}
    syncSettings();
  });
$('set-shaders').addEventListener('click', () => {
  $('settings').close();
  openShaderTab();
});

document.addEventListener('keydown', (e) => {
  if (take) {
    // Keys would change the view mid-take; Esc cancels it
    if (e.key === 'Escape') take.cancelled = true;
    return;
  }
  if (document.querySelector('dialog[open]')) return; // any open dialog owns the keyboard; Esc still closes it natively
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const k = shortcutKey(e);
  if (COMPARISON) return comparison?.shortcut(e, k, mod);
  if (studio) {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    // Holding Escape to dismiss search must not also cancel a corner or leave Studio.
    if (k === 'Escape' && e.repeat) return e.preventDefault();
    if (!$('palette').hidden) {
      if (k === 'Escape' || (mod && k === 'k')) {
        e.preventDefault();
        const back = picking?.parent;
        closePalette();
        if (back) {
          openPalette(back.query);
          palSel = back.index;
          renderPalette();
        }
        parentSearch = null;
      }
      return;
    }
    if (k === 'Escape' && e.target.id === 'st-layer') return canvas.focus();
    if (['m', 'Enter', 'PageUp', 'PageDown'].includes(k) || k.startsWith('Arrow')) pointerAim = false;
    if (!studio.tools.keydown(e) && k === 'Escape') studio.action('exit');
    return;
  }
  if (mod && k === 'k') {
    e.preventDefault();
    $('palette').hidden ? openPalette('') : closePalette();
    return;
  }
  if (mod && k === 'b') {
    e.preventDefault();
    toggle('sidebar');
    return;
  }
  if (!$('palette').hidden) {
    if (k === 'Escape') {
      e.preventDefault();
      closePalette();
    }
    return;
  }
  if (composing() && k === 'Escape') return closeShot();
  if (composing() && k === 's' && e.shiftKey && !mod && !e.altKey) return copyScreenshot();
  // Keys a control uses itself aren't shortcuts too: typing, picking in a dropdown, moving through a list
  if (e.key !== 'Escape' && (e.defaultPrevented || e.target.closest?.('input, textarea, select'))) return;
  if (mod || e.altKey) return;
  if (k === 'Escape') {
    if (!$('server-menu').hidden) return closeServerMenu();
    if (e.target.id === 'mat-filter' || e.target.id === 'file-filter') {
      e.target.blur();
      return;
    }
    if (S.pinPick) return cancelPin();
    if (zones?.draft && !zones.busy) return cancelZone();
    if (S.pickMode) return setPickMode(null);
    const walking = walkIndex() >= 0;
    if (narrow.matches && !e.defaultPrevented) {
      const panel = ['sidebar', 'inspector'].find((p) => !$('app').classList.contains(`no-${p}`));
      // In Details, honor “Press Esc to show everything” before dismissing the material list.
      if (panel === 'inspector' && SH.tab === 'details' && S.iso >= 0 && !walking) {
        for (const prior of $('toasts').querySelectorAll('[data-isolation]')) prior.remove();
      } else if (panel) return toggle(panel, false);
    }
    if (walking && !e.target.closest?.('input, textarea')) return unwalk();
    if (S.iso >= 0) {
      S.iso = -1;
      visibilityChanged();
    }
    return;
  }
  if (k === '?') {
    e.preventDefault();
    openPalette('');
    return;
  }
  if (!S.data) return;
  if ((k === 'PageUp' || k === 'PageDown') && (S.layerMode === 'all' || S.layerMode === 'order')) return;
  const top = zones?.bounds?.max[1] ?? S.data.size[1] - 1;
  const act = {
    f: fit,
    r: () => e.repeat || open(S.desc, { force: true }),
    s: e.shiftKey ? copyScreenshot : screenshot,
    i: () => toggle('inspector'),
    b: () => setBlueprint(camera === persp && S.preset),
    l: () => setLayer({ all: 'below', below: 'single', single: 'order', order: 'all' }[S.layerMode]),
    g: () => S.status && toggleGhosts(),
    v: () => setShaderEnabled(!SH.settings.enabled),
    1: () => setFilter('all'),
    2: () => setFilter('remaining'),
    3: () => setFilter('problems'),
    n: () => (steppingChanges() ? stepChange : walk)(e.shiftKey ? -1 : 1),
    m: () => !e.repeat && toggleMeasure(),
    ArrowUp: () =>
      S.layerMode === 'order'
        ? setStep(S.step + 1)
        : setLayer(S.layerMode === 'all' ? 'below' : null, S.layerMode === 'all' ? top : S.layerY + 1),
    ArrowDown: () =>
      S.layerMode === 'order'
        ? setStep(S.step - 1)
        : setLayer(S.layerMode === 'all' ? 'below' : null, S.layerMode === 'all' ? top - 1 : S.layerY - 1),
    PageUp: () => setLayer(null, S.layerY + 1),
    PageDown: () => setLayer(null, S.layerY - 1),
  }[k];
  if (act) {
    e.preventDefault();
    act();
  }
});

function toast(title, body, opts = {}) {
  const el = document.createElement('div');
  el.className = `toast${opts.error ? ' error' : ''}`;
  el.setAttribute('role', opts.error ? 'alert' : 'status');
  // Only pages in a secure context have a clipboard. Every place the viewer runs is one, but elsewhere there's no button.
  const copy = opts.error && navigator.clipboard;
  el.innerHTML = `${opts.icon || (opts.error ? ICON.alert : ICON.check)}<div class="t-body">${esc(title)}${body ? `<small>${esc(body)}</small>` : ''}</div>${opts.action ? `<button class="t-action">${esc(opts.action)}</button>` : ''}${copy ? `<button type="button" class="icon-btn sm t-copy" aria-label="${t('Copy error message')}" data-tip="${t('Copy error message')}">${ICON.copy}</button>` : ''}<button type="button" class="icon-btn sm t-close" aria-label="${t('Close notification')}">${ICON.x}</button>`;
  if (copy)
    el.querySelector('.t-copy').addEventListener('click', (e) =>
      copyToast(e.currentTarget, body ? `${title}\n${body}` : title),
    );
  if (opts.action)
    el.querySelector('.t-action').addEventListener('click', () => {
      el.remove();
      opts.run();
    });
  el.querySelector('.t-close').addEventListener('click', () => el.remove());
  $('toasts').append(el);
  // Errors stay until closed, so a player who looked away still sees what failed.
  if (!opts.error && !opts.sticky) setTimeout(() => el.remove(), opts.action ? 7000 : 3500);
  while ($('toasts').children.length > 3) $('toasts').firstElementChild.remove();
  return el;
}

// Narrow layouts keep this much free under the toasts (style.css).
new ResizeObserver(([e]) => {
  const h = e.contentRect.height;
  document.documentElement.style.setProperty('--toasts', `${h && h + 16}px`);
}).observe($('toasts'));

/** Copies an error toast's text. For 2 s the button's icon and a tooltip say whether that worked. */
function copyToast(btn, text) {
  btn.label ??= btn.getAttribute('aria-label');
  const show = (icon, label, state) => {
    btn.innerHTML = icon;
    btn.setAttribute('aria-label', label);
    btn.dataset.tip = label;
    btn.dataset.state = state;
  };
  const done = (icon, label, state) => {
    if (!btn.isConnected) return;
    show(icon, label, state);
    $('announce').textContent = label; // screen readers don't reliably read a focused button's new label
    clearTimeout(tipTimer);
    showTip(btn);
    clearTimeout(btn.reset);
    btn.reset = setTimeout(() => {
      show(ICON.copy, btn.label, '');
      $('announce').textContent = '';
      if (tipOf === btn) $('tooltip').hidden = true;
    }, 2000);
  };
  navigator.clipboard.writeText(text).then(
    () => done(ICON.check, t('Copied'), 'ok'),
    () => done(ICON.alert, t("Couldn't copy"), 'failed'),
  );
}

let tipTimer = 0;
let tipOf = null; // the element the tooltip last showed for
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest('[data-tip]');
  clearTimeout(tipTimer);
  if (!t) {
    $('tooltip').hidden = true;
    return;
  }
  tipTimer = setTimeout(() => showTip(t), 350);
});

function showTip(t) {
  const tip = $('tooltip');
  tipOf = t;
  tip.innerHTML =
    esc(t.dataset.tip) +
    (t.dataset.key ? ` <kbd class="kbd">${esc(t.dataset.key.replace('mod', MOD).replace('+', ' '))}</kbd>` : '');
  tip.hidden = false;
  const r = t.getBoundingClientRect(),
    w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.bottom + 6 + tip.offsetHeight > innerHeight ? r.top - tip.offsetHeight - 6 : r.bottom + 6}px`;
}
document.addEventListener('mousedown', () => {
  clearTimeout(tipTimer);
  $('tooltip').hidden = true;
});

try {
  const theme = localStorage.getItem('litweb.theme');
  if (theme) document.documentElement.dataset.theme = theme;
  if (localStorage.getItem('litweb.hint') === '0') $('hint').style.opacity = '0';
  // A window's first load copies the last layout, so another window changing it later leaves this one's alone.
  for (const k of LAYOUT)
    if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, localStorage.getItem(k) ?? '');
  if (sessionStorage.getItem('litweb.tab') === 'shaders' && !NO_GAME) SH.tab = 'shaders';
  // The server comes from the address if it names one (a reload, or a window opened from another), else the last pick.
  const q = new URLSearchParams(location.search);
  S.server = q.has('server') ? q.get('server') || null : localStorage.getItem('litweb.server');
  S.hidden = new Set(JSON.parse(localStorage.getItem('litweb.hidden') || '[]'));
  const cam = sessionStorage.getItem('litweb.camera');
  if (PRESETS[cam]) setBlueprint(cam, false);
  S.haveNeed = localStorage.getItem('litweb.haveNeed') !== '0';
  if (localStorage.getItem('litweb.matMode') === 'raw') S.matMode = 'raw';
  S.hideItems = localStorage.getItem('litweb.hideItems') === '1';
} catch {}
if (!EXPORT && !FILES) history.replaceState(null, '', pageUrl() + location.hash);
window.litescape?.setTheme?.(document.documentElement.dataset.theme || '');
window.litescape?.setLang?.(lang); // the desktop app's menus and pages follow it; older apps lack setLang
if (window.litescape && NOTIFY && Notification.permission === 'default') Notification.requestPermission(); // the app grants it without asking
translateDom();
if (S.demo && window === window.top) {
  const notice = document.createElement('div');
  notice.className = 'demo-notice';
  notice.setAttribute('role', 'note');
  notice.textContent = t('Recorded demo · The server and players are simulated. Shared edits aren’t saved.');
  document.body.prepend(notice);
  new ResizeObserver(() => {
    $('view-menu').style.setProperty('--mac-bar', `${$('stage').getBoundingClientRect().top}px`);
  }).observe(notice);
}
document.querySelectorAll('[data-mod]').forEach((k) => {
  k.textContent = `${MOD} ${k.textContent}`;
});
restorePanels();
if (canPopOut) $('pal-new-window').hidden = false;
// Another window or tab changed a setting they all share. The view, server and panels stay this window's own.
addEventListener('storage', (e) => {
  // A reload from the other window would discard the farm setup. The next Farm Test opens in the new language.
  if (e.key === 'litweb.lang' && !S.farmFor) applyLanguage();
  if (S.api?.app && S.data && (e.key === 'litweb.pins' || e.key === 'litweb.gathered')) renderInspector();
  if (e.key === 'litweb.theme') {
    if (e.newValue) document.documentElement.dataset.theme = e.newValue;
    else delete document.documentElement.dataset.theme;
    applyTheme();
  }
  if (e.key === 'litweb.hidden') {
    try {
      S.hidden = new Set(JSON.parse(e.newValue || '[]'));
    } catch {}
    renderAll();
  }
  if (e.key === 'litweb.notify')
    try {
      notifyOn = JSON.parse(e.newValue) || {}; // a switch turned off in one window stops notifications from all
    } catch {}
  if ($('settings').open) syncSettings();
});
if (pickLanguage() !== lang) applyLanguage();
// Back, Forward or an edited hash. The browser already moved, so this adds no entry of its own. Not hashchange: it
// skips entries whose query differs, from before a server switch.
addEventListener('popstate', async () => {
  if (COMPARISON || EXPORT || FILES?.single || studio?.traverse()) return;
  history.replaceState(null, '', pageUrl() + location.hash); // an entry from before a server switch names the old one
  const d = parseHash();
  // The desktop app opens a file it just added by setting the hash, before this page's state poll has listed it.
  if (d?.type === 'file' && S.api && !exists(d)) {
    S.api = await api('api/state').catch(() => S.api);
    onState();
  }
  if (d && exists(d)) open(d, { replace: true });
  else if (S.desc) showHash(hashOf(S.desc), false); // another server's view, or one that's gone: name the open one
});
// A view link (Connected parts, Portals) opens through open(), so a block in the open view adds no history entry.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#/"]');
  if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // keep new-tab clicks
  e.preventDefault();
  const d = parseHash(a.getAttribute('href'));
  if (d && exists(d)) open(d);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && S.desc && S.desc.type !== 'selection') pollStatus(true);
});
setInterval(() => {
  if (S.counts && !$('app').classList.contains('no-inspector')) {
    const u = $('updated-at');
    if (u) u.textContent = progressText(S, t);
  }
}, 1000);
applyTheme();
resize();
requestAnimationFrame(frame);
if (FILES)
  Object.assign(FILES.hooks, {
    toast,
    setLang,
    progress: (p) =>
      setLoadingText(
        p >= 1
          ? t('Reading the file…')
          : p
            ? t('Downloading… {pct}%', { pct: Math.floor(p * 100) })
            : t('Downloading…'),
      ),
    listed: showFile,
    updated: (id) => {
      if (S.desc?.id === id) renderInspector();
    },
    refused: (why) => toast(t("Couldn't open the file"), why, { error: true }),
  });
pollState();
if (!NO_GAME) pollPlayers();
if (FARM_TEST) pollFarm();
if (!COMPARISON) loadShaderIndex();

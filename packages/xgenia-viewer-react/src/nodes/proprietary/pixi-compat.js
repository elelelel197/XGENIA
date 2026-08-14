'use strict';

// Open-source compatibility layer for the Pixi slot nodes used by DarkAlice.
// The commercial Pixi package is not present in this checkout, so this keeps
// the same node names/ports and renders a lightweight DOM reel controller.
const React = require('react');
const { createNodeFromReactComponent } = require('../../react-component-node');
const shared = require('../../node-shared-port-definitions');
const NodeSharedPortDefinitions = shared.default || shared;

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function parseList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try { return JSON.parse(value.replace(/,\s*]/g, ']')); } catch (_) { return []; }
}

function visibleRows(strips, stops, rows) {
  const count = Math.max(1, Number(rows) || 3);
  return toArray(strips).map((strip, column) => {
    const values = toArray(strip);
    if (!values.length) return [];
    const stop = Number(stops && stops[column]);
    const start = Number.isFinite(stop) && values.length > count ? ((Math.floor(stop) % values.length) + values.length) % values.length : 0;
    return Array.from({ length: Math.min(count, Math.max(count, values.length)) }, (_, row) => values[(start + row) % values.length]);
  });
}

function imageFor(symbol, images) {
  const index = Math.max(0, Number(symbol) - 1);
  return typeof images[index] === 'string' ? images[index] : undefined;
}

function CompatPixiReel(props) {
  const strips = toArray(props.reelStrips);
  const rows = visibleRows(strips, props.stopPositions, props.rows || 3);
  const images = parseList(props.symbolImages);
  const spinning = !!props.spinning;
  const duration = Math.max(250, Number(props.spinDuration) || 500);
  const width = props.width || 710;
  const height = props.height || 350;

  return React.createElement('div', {
    className: props.className,
    style: Object.assign({
      width,
      height,
      minWidth: 320,
      minHeight: 180,
      overflow: 'hidden',
      position: 'relative',
      background: '#101522',
      borderRadius: 8,
      boxSizing: 'border-box'
    }, props.style || {})
  },
  React.createElement('style', { dangerouslySetInnerHTML: { __html: '@keyframes xgeniaCompatPixiSpin{0%{transform:translateY(-18%)}50%{transform:translateY(18%)}100%{transform:translateY(-18%)}}' } }),
  React.createElement('div', { style: { display: 'flex', width: '100%', height: '100%', gap: 4, padding: 8, boxSizing: 'border-box' } },
    rows.length ? rows.map((reel, column) => React.createElement('div', {
      key: 'reel-' + column,
      style: { flex: 1, overflow: 'hidden', border: '1px solid #334155', borderRadius: 4, background: '#0b1220' }
    }, React.createElement('div', {
      style: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        justifyContent: 'center',
        animation: spinning ? `xgeniaCompatPixiSpin ${duration}ms linear infinite` : 'none'
      }
    }, reel.map((symbol, row) => {
      const src = imageFor(symbol, images);
      return React.createElement('div', {
        key: column + '-' + row,
        style: { flex: 1, minHeight: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e2e8f0', fontFamily: 'monospace', fontSize: 18, background: row % 2 ? '#111827' : '#172033' }
      }, src ? React.createElement('img', { src, alt: String(symbol), style: { maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' } }) : String(symbol));
    })))) : React.createElement('div', { style: { color: '#94a3b8', margin: 'auto' } }, 'No reel data')
  ));
}

const PixiReelControllerDefinition = {
  name: 'PixiReelController',
  displayNodeName: 'Pixi Reel Controller (Compatibility)',
  category: 'Visual',
  allowChildren: false,
  defaultCss: { width: '710px', height: '350px', position: 'relative', display: 'block' },
  inputProps: {
    reelStrips: { displayName: 'Reel Strips', type: 'array', default: [] },
    stopPositions: { displayName: 'Stop Positions', type: 'array', default: [] },
    spinResult: { displayName: 'Spin Result', type: 'object', default: null },
    symbolImages: { displayName: 'Symbol Images', type: 'string', default: '[]' },
    symbolVideos: { displayName: 'Symbol Videos', type: 'string', default: '[]' },
    rows: { displayName: 'Rows', type: 'number', default: 3 },
    width: { displayName: 'Width', type: 'number', default: 710 },
    height: { displayName: 'Height', type: 'number', default: 350 },
    cellWidth: { displayName: 'Cell Width', type: 'number', default: 512 },
    cellHeight: { displayName: 'Cell Height', type: 'number', default: 512 },
    spinDuration: { displayName: 'Spin Duration', type: 'number', default: 500 },
    spinning: { displayName: 'Spinning', type: 'boolean', default: false },
    spinToken: { displayName: 'Spin Token', type: 'number', default: 0 }
  },
  inputs: {
    spin: { type: 'signal', displayName: 'Spin', valueChangedToTrue() { this.startCompatSpin(); } },
    stop: { type: 'signal', displayName: 'Stop', valueChangedToTrue() { this.stopCompatSpin(); } },
    initialize: { type: 'signal', displayName: 'Initialize', valueChangedToTrue() { this.stopCompatSpin(); this.forceUpdate(); } },
    preloadTextures: { type: 'signal', displayName: 'Preload Textures', valueChangedToTrue() { this.forceUpdate(); } },
    celebrateWin: { type: 'signal', displayName: 'Celebrate Win', valueChangedToTrue() { this.forceUpdate(); } },
    canQuickSpin: { type: 'boolean', displayName: 'Can Quick Spin', default: false },
    column0: { type: 'reference', displayName: 'Column 0' },
    column1: { type: 'reference', displayName: 'Column 1' },
    column2: { type: 'reference', displayName: 'Column 2' },
    column3: { type: 'reference', displayName: 'Column 3' },
    column4: { type: 'reference', displayName: 'Column 4' }
  },
  outputs: {
    currentSymbols: { type: 'array', displayName: 'Current Symbols', getter() { return visibleRows(this.props.reelStrips, this.props.stopPositions, this.props.rows); } },
    isSpinning: { type: 'boolean', displayName: 'Is Spinning', getter() { return !!this._compatState.spinning; } },
    onAllStopped: { type: 'signal', displayName: 'On All Stopped' },
    onNextAnimation: { type: 'signal', displayName: 'On Next Animation' }
  },
  initialize() {
    this._compatState = { spinning: false, token: 0, timer: null };
  },
  methods: {
    startCompatSpin() {
      if (!this._compatState) this.initialize();
      this._compatState.spinning = true;
      this._compatState.token += 1;
      this.props.spinToken = this._compatState.token;
      this.props.spinning = true;
      this.flagOutputDirty('isSpinning');
      this.forceUpdate();
      if (this._compatState.timer) clearTimeout(this._compatState.timer);
      this._compatState.timer = setTimeout(() => this.stopCompatSpin(), Math.max(250, Number(this.props.spinDuration) || 500));
    },
    stopCompatSpin() {
      if (!this._compatState) return;
      const wasSpinning = this._compatState.spinning;
      this._compatState.spinning = false;
      this.props.spinning = false;
      this.flagOutputDirty('isSpinning');
      this.forceUpdate();
      if (wasSpinning && this.hasOutput('onAllStopped')) this.sendSignalOnOutput('onAllStopped');
    }
  },
  getReactComponent() { return CompatPixiReel; }
};

NodeSharedPortDefinitions.addDimensions(PixiReelControllerDefinition, { defaultSizeMode: 'explicit', contentLabel: 'Pixi Reel Controller' });
NodeSharedPortDefinitions.addTransformInputs(PixiReelControllerDefinition);
NodeSharedPortDefinitions.addMarginInputs(PixiReelControllerDefinition);
NodeSharedPortDefinitions.addAlignInputs(PixiReelControllerDefinition);

function CompatPixiPlaceholder() {
  return React.createElement('div', { style: { display: 'none' } });
}

function placeholder(name) {
  const def = {
    name,
    category: 'Visual',
    allowChildren: name === 'pixi.Stage',
    mountedInput: false,
    inputs: {},
    outputs: { nodeReference: { type: 'reference', displayName: 'Node Reference', getter() { return this; } } },
    getReactComponent() { return CompatPixiPlaceholder; }
  };
  NodeSharedPortDefinitions.addDimensions(def, { defaultSizeMode: 'explicit', contentLabel: name });
  NodeSharedPortDefinitions.addTransformInputs(def);
  return createNodeFromReactComponent(def);
}

module.exports = [
  createNodeFromReactComponent(PixiReelControllerDefinition),
  placeholder('pixi.Stage'),
  placeholder('pixi.Sprite'),
  placeholder('pixi.ReelColumn'),
  placeholder('pixi.ReelCell'),
  placeholder('Render Paylines Pixi'),
  placeholder('SlotMainEngine')
];

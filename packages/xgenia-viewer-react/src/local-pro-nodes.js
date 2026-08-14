'use strict';

// Local fallback for the private package. Keeping the same module shape lets
// the existing external-module loader register these nodes without changing
// the viewer bootstrap or webpack configuration.
module.exports = {
  name: '@xgenia/pro-nodes',
  version: 'local-compat',
  nodes: require('../../xgenia-runtime/src/nodes/slot-games').concat(
    require('./nodes/proprietary/pixi-compat')
  )
};

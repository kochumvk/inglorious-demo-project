'use strict';

function createApp() {
  return {
    name: 'inglorious-demo-project',
    mode: 'demo',
    ready: true,
    startedAt: new Date().toISOString(),
  };
}

module.exports = { createApp };

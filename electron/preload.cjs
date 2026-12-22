'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('clinicDesktop', {
  isDesktop: true,
  platform: process.platform,
});

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('cadenceDesktop', {
  isDesktop: true,
  platform: process.platform,
});

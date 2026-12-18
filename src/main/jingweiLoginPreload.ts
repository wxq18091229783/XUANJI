import { contextBridge, ipcRenderer } from 'electron';

import { JingweiIpc, type JingweiLoginApi } from '../shared/jingwei/constants';

contextBridge.exposeInMainWorld('jingweiLogin', {
  configure: settings => ipcRenderer.invoke(JingweiIpc.Configure, settings),
  local: () => ipcRenderer.invoke(JingweiIpc.Local),
  defaults: () => ipcRenderer.invoke(JingweiIpc.Defaults),
  signIn: input => ipcRenderer.invoke(JingweiIpc.SignIn, input),
} satisfies JingweiLoginApi);

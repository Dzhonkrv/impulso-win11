'use strict';
// Llamadas documentadas de Windows para cambiar cómo se reparte el equipo entre programas.
const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const user32 = koffi.load('user32.dll');
const f = (lib, sig) => lib.func(sig);
const OpenProcess = f(kernel32, 'void* __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
const CloseHandle = f(kernel32, 'bool __stdcall CloseHandle(void* h)');
const GetPriorityClass = f(kernel32, 'uint32_t __stdcall GetPriorityClass(void* h)');
const SetPriorityClass = f(kernel32, 'bool __stdcall SetPriorityClass(void* h, uint32_t cls)');
const GetAffinity = f(kernel32, 'bool __stdcall GetProcessAffinityMask(void* h, _Out_ uint64_t* process, _Out_ uint64_t* system)');
const SetAffinity = f(kernel32, 'bool __stdcall SetProcessAffinityMask(void* h, uint64_t mask)');
const GetInfo = f(kernel32, 'bool __stdcall GetProcessInformation(void* h, int cls, void* info, uint32_t size)');
const SetInfo = f(kernel32, 'bool __stdcall SetProcessInformation(void* h, int cls, void* info, uint32_t size)');
const EmptyWorkingSet = f(kernel32, 'bool __stdcall K32EmptyWorkingSet(void* h)');
const GetForegroundWindow = f(user32, 'void* __stdcall GetForegroundWindow()');
const GetWindowPid = f(user32, 'uint32_t __stdcall GetWindowThreadProcessId(void* hwnd, _Out_ uint32_t* pid)');

const QUERY = 0x1000;
const SET_INFO = 0x0200;
const SET_QUOTA = 0x0100;
const BELOW_NORMAL = 0x4000;
const MEMORY_PRIORITY = 0;
const POWER_THROTTLING = 4;

function withProcess(pid, access, fn) {
  const h = OpenProcess(access, false, pid);
  if (!h) return null;
  try { return fn(h); } finally { CloseHandle(h); }
}
const set = (pid, fn) => withProcess(pid, QUERY | SET_INFO, fn) === true;

module.exports = {
  // Estado previo, para poder deshacer. null si Windows no deja tocar el proceso.
  read: (pid) => withProcess(pid, QUERY, (h) => {
    const process = [0];
    const system = [0];
    const memory = new Uint32Array(1);
    const priority = GetPriorityClass(h);
    if (!priority || !GetAffinity(h, process, system)) return null;
    return { priority, affinity: String(process[0]), memory: GetInfo(h, MEMORY_PRIORITY, memory, 4) ? memory[0] : 5 };
  }),
  lowerPriority: (pid) => set(pid, (h) => SetPriorityClass(h, BELOW_NORMAL)),
  setPriority: (pid, value) => set(pid, (h) => SetPriorityClass(h, value)),
  setAffinity: (pid, mask) => set(pid, (h) => SetAffinity(h, BigInt(mask))),
  // EcoQoS: Windows lo ejecuta de forma eficiente. false devuelve la gestión a Windows.
  setEco: (pid, on) => set(pid, (h) => SetInfo(h, POWER_THROTTLING, new Uint32Array([1, on ? 1 : 0, on ? 1 : 0]), 12)),
  // 1 = muy baja … 5 = normal. Sus páginas serán las primeras en salir si falta RAM.
  setMemoryPriority: (pid, value) => set(pid, (h) => SetInfo(h, MEMORY_PRIORITY, new Uint32Array([value]), 4)),
  // Lo que hacen los "limpiadores de RAM". Solo se usa en el laboratorio para medirlo.
  emptyWorkingSet: (pid) => withProcess(pid, QUERY | SET_QUOTA, (h) => EmptyWorkingSet(h)) === true,
  foregroundPid() {
    const pid = [0];
    const window = GetForegroundWindow();
    if (window) GetWindowPid(window, pid);
    return pid[0];
  },
};

'use strict';
// Decide qué programas se pueden frenar. Ante la duda, no se toca.
const PROTECTED = new Set(`system idle registry smss csrss wininit winlogon services lsass svchost fontdrvhost dwm
explorer sihost ctfmon taskhostw runtimebroker shellexperiencehost startmenuexperiencehost searchhost textinputhost
applicationframehost conhost wmiprvse spoolsv audiodg memory_compression secure_system vmmem
msmpeng nissrv securityhealthservice securityhealthsystray smartscreen avp avastsvc avgsvc mbamservice
ekrn egui bdagent mcshield nortonsecurity
easyanticheat easyanticheat_eos beservice beclient vgc vgtray faceit faceitservice
nvcontainer nvdisplay.container nvsphelper64 atiesrxx atieclxx radeonsoftware amdrsserv
impulso electron taskmgr
obs64 obs32 discord voicemeeter voicemeeterpro wavelink`.split(/\s+/));

const MIN_MB = 30;

// processes: [{pid, name, session, memoryMb}]
function pickBackground(processes, { ownPid, session, gamePid, foregroundPid }) {
  const spared = new Set(processes.filter((p) => p.pid === gamePid || p.pid === foregroundPid || p.pid === ownPid)
    .map((p) => p.name.toLowerCase()));
  return processes.filter((p) => {
    const name = p.name.toLowerCase();
    return p.pid > 4 && p.session === session && !PROTECTED.has(name) && !spared.has(name) && p.memoryMb >= MIN_MB;
  });
}

// Máscara con los últimos núcleos lógicos, para dejar los primeros al juego.
function laneMask(cpus, share = 1 / 3) {
  if (cpus < 4) return null;
  const count = Math.max(2, Math.floor(cpus * share));
  return ((1n << BigInt(count)) - 1n) << BigInt(cpus - count);
}

module.exports = { pickBackground, laneMask, PROTECTED, MIN_MB };

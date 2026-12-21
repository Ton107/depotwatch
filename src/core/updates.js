'use strict';
/** Version comparison and the right download for this computer. */

const parse = (v) => String(v || '').replace(/^v/i, '').split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);

/** true if version a is newer than b */
function newer(a, b) {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The installer that fits the platform: dmg on a Mac (Apple chip or Intel), setup on Windows, AppImage on Linux. */
function pickAsset(assets, platform, arch) {
  const list = (assets || []).filter((a) => /^https:\/\/github\.com\//.test(a.url));
  const find = (re) => list.find((a) => re.test(a.name));
  if (platform === 'darwin') return (arch === 'arm64' ? find(/mac-arm64\.dmg$/i) : find(/mac-x64\.dmg$/i)) || find(/\.dmg$/i) || null;
  if (platform === 'win32') return find(/setup.*\.exe$/i) || find(/\.exe$/i) || null;
  if (platform === 'linux') return find(/\.appimage$/i) || find(/\.deb$/i) || null;
  return null;
}

module.exports = { newer, pickAsset };

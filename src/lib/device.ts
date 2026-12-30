/** "Chrome · macOS" from what the browser says about itself. */
export function deviceName(agent: string) {
  if (!agent) return "";
  const browser = /Edg/.test(agent) ? "Edge" : /OPR|Opera/.test(agent) ? "Opera" : /coc_coc/i.test(agent) ? "Cốc Cốc" : /SamsungBrowser/.test(agent) ? "Samsung Internet" : /Firefox|FxiOS/.test(agent) ? "Firefox" : /Chrome|CriOS/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "";
  const system = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Mac OS X|Macintosh/.test(agent) ? "macOS" : /Linux|CrOS/.test(agent) ? "Linux" : "";
  return [browser, system].filter(Boolean).join(" · ");
}
export const isPhone = (agent: string) => /iPhone|iPad|Android|Mobile/.test(agent);

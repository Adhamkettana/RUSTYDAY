export const desktopSources: Record<string, string> = {
  'chrome.exe': 'chrome',
  'msedge.exe': 'edge',
  'firefox.exe': 'firefox',
  'code.exe': 'vscode',
  'discord.exe': 'discord',
  'steam.exe': 'steam',
  'spotify.exe': 'spotify',
  'explorer.exe': 'explorer',
  'whatsapp.exe': 'whatsapp',
  'telegram.exe': 'telegram',
  'obsidian.exe': 'obsidian',
  'notion.exe': 'notion',
  'githubdesktop.exe': 'github',
}
export const phoneSources = [
  'chrome',
  'edge',
  'firefox',
  'spotify',
  'youtube',
  'samsung_health',
  'whatsapp',
  'discord',
  'telegram',
  'github',
  'notion',
  'obsidian',
  'steam',
  'udemy',
]
export function approvedSource(
  exe: string,
  allowed: (name: string) => boolean,
  consent: (source: string) => boolean,
) {
  const source = desktopSources[exe.toLowerCase()]
  return source &&
    allowed('integration.windows') &&
    allowed('feature.observation.app_usage') &&
    allowed('integration.' + source) &&
    consent(source)
    ? source
    : ''
}
export class Distraction {
  private since = 0
  private last = 0
  private sample = 0
  update(active: boolean, now: number) {
    if (!active || now - this.sample > 45000 || now < this.sample) {
      this.since = 0
      this.last = 0
    }
    this.sample = now
    if (!active) return 0
    if (!this.since) this.since = now
    const passed = (now - this.since) / 60000
    const level = passed >= 30 ? 30 : passed >= 15 ? 15 : passed >= 5 ? 5 : 0
    if (level <= this.last) return 0
    this.last = level
    return level
  }
}

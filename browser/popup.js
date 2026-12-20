const api = globalThis.browser || chrome
const get = (id) => document.getElementById(id)
let host = ''
async function load() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  if (tab?.url?.startsWith('https://')) host = new URL(tab.url).hostname
  get('domain').textContent = host || 'Manual entry'
  const { labels = {} } = await api.storage.local.get('labels')
  get('course').value = labels[host] || ''
}
document.querySelector('form').onsubmit = async (event) => {
  event.preventDefault()
  const title = get('course').value.trim()
  if (!title) return
  const receipt = {
    format: 'RUSTYDAY-progress-1',
    id: crypto.randomUUID(),
    host,
    title,
    amount: +get('qty').value,
  }
  try {
    await navigator.clipboard.writeText(JSON.stringify(receipt))
    const { labels = {} } = await api.storage.local.get('labels')
    if (host) await api.storage.local.set({ labels: { ...labels, [host]: title } })
    get('info').textContent =
      'Copied. Select your browser in Connections and review the matching goal before applying.'
  } catch {
    get('info').textContent = 'Clipboard unavailable. Enter progress in RUSTYDAY directly.'
  }
}
get('reset').onclick = async () => {
  await api.storage.local.remove('labels')
  get('course').value = ''
  get('info').textContent = 'Labels cleared.'
}
load()

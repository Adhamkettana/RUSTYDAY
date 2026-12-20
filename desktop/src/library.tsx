import React, { useState } from 'react'
import { type Item, make, uid } from './engine'
import { write, erase, active, phone, libraryAllowed, native, withLibrary, transfers } from './store'
export function Library({ items }: { items: Item[] }) {
  const [status, say] = useState(''),
    [busy, set] = useState(false)
  const allowed = libraryAllowed()
  async function execute(f: Parameters<typeof withLibrary<void>>[0]) {
    if (busy || !allowed) return
    set(true)
    try {
      await withLibrary(f)
    } catch (e) {
      say(e instanceof Error ? e.message : 'Transfer failed. Check the project and bucket.')
    } finally {
      set(false)
    }
  }
  return (
    <div className="inset stack">
      <h3>Selected files</h3>
      <small>
        Optional private bucket · 25 MiB per file. Only a file you pick and approve is uploaded. No text
        extraction or AI processing. Removing a local label does not delete a cloud object.
      </small>
      {!allowed ? (
        <p>Connect Supabase, enable Library sync and leave private mode to transfer files.</p>
      ) : (
        <label>
          Pick a file
          <input
            disabled={busy}
            type="file"
            accept="*/*"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              if (file.size > 25 * 1024 * 1024) return say('Choose a file under 25 MiB.')
              const exists = items.some((i) => i.title === file.name && i.amount === file.size)
              if (
                !confirm(
                  (exists ? 'This file may already exist. ' : '') +
                    'Upload ' +
                    file.name +
                    ' (' +
                    file.size +
                    ' bytes) and its name to your Supabase account?',
                )
              )
                return
              void execute(async (libraryObject, guard) => {
                const id = uid()
                await libraryObject(id, 'upload', file)
                write(
                  make('resource', file.name, {
                    id,
                    mod: 'knowledge',
                    value: id,
                    amount: file.size,
                    unit: 'bytes',
                    phase: 'file',
                    share: true,
                    feature: 'module.knowledge.selective_sync',
                  }),
                )
                say('Uploaded the selected file.')
              })
            }}
          />
        </label>
      )}
      {items
        .filter((i) => i.kind === 'resource' && i.phase === 'file' && i.value)
        .map((t) => (
          <div key={t.id} className="entry">
            <span className="grow">
              {t.title}
              <small> · {t.amount} bytes</small>
            </span>
            <button
              disabled={busy || !allowed}
              onClick={() =>
                void execute(async (libraryObject, guard) => {
                  if (!confirm('Download ' + t.title + ' from your private bucket?')) return
                  const data = await libraryObject(t.value!, 'download')
                  if (!data) return
                  guard()
                  if (phone) {
                    guard()
                    if (native('fileBegin', t.title) !== 'ok') throw Error('Could not prepare a download')
                    try {
                      for (let i = 0; i < data.size; i += 49152) {
                        const stream = new FileReader()
                        const payload = await new Promise<string>((ok, fail) => {
                          stream.onload = () => ok(String(stream.result).split(',')[1])
                          stream.onerror = fail
                          stream.readAsDataURL(data.slice(i, i + 49152))
                        })
                        guard()
                        if (native('fileChunk', payload) !== 'ok')
                          throw Error('Could not write temporary download')
                      }
                    } catch (err) {
                      native('fileCancel')
                      throw err
                    }
                    if (native('fileSave') !== 'ok') throw Error('Could not start export')
                  } else {
                    const a = document.createElement('a')
                    a.download = t.title
                    a.href = URL.createObjectURL(data)
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
                  }
                  say('Download handed to your device.')
                })
              }
            >
              Save copy
            </button>
            <button
              disabled={busy || !allowed}
              onClick={() =>
                void execute(async (libraryObject, guard) => {
                  if (
                    !confirm(
                      'Delete the private cloud copy of ' +
                        t.title +
                        ' and its planner record? This cannot be undone.',
                    )
                  )
                    return
                  await libraryObject(t.value!, 'delete')
                  erase(t)
                  say('Cloud file removed.')
                })
              }
            >
              Remove
            </button>
          </div>
        ))}
      {busy && (
        <button
          onClick={() => {
            transfers.revoke()
            say('Stopping transfer…')
          }}
        >
          Stop transfer
        </button>
      )}
      {status && <small role="status">{status}</small>}
    </div>
  )
}

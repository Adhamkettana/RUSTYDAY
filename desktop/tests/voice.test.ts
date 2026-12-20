import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  appendDraft,
  dictationProfile,
  speechHeader,
  availableEngines,
  canDictate,
  emptyVoiceStatus,
  engineAllowed,
  onlineConsent,
  onlineExplanation,
  onlineNote,
  parseFailure,
  parseStatus,
  pickEngine,
  privateNote,
  subscribeVoice,
  voiceErrorMessage,
  voiceErrorForEngine,
  type VoiceFailure,
} from '../src/voice'
import { defaults, on } from '../src/flags'

test('local and cloud speech switches default on and stay independent', () => {
  assert.equal(defaults['feature.voice.local_speech'], true)
  assert.equal(defaults['feature.voice.cloud_speech'], true)
  assert.equal(on('feature.voice.local_speech', {}), true)
  assert.equal(on('feature.voice.cloud_speech', {}), true)
  assert.equal(on('feature.voice.cloud_speech', { 'feature.voice.local_speech': false }), true)
  assert.equal(on('feature.voice.local_speech', { 'feature.voice.cloud_speech': false }), true)
  assert.equal(on('feature.voice.cloud_speech', { 'feature.voice.cloud_speech': false }), false)
  assert.equal(on('feature.voice.local_speech', { 'feature.voice.local_speech': false }), false)
  assert.equal(on('feature.voice.cloud_speech', { 'feature.voice': false }), false)
})

test('dictation defaults to the private model and remembers valid choices per flag', () => {
  assert.equal(pickEngine(null, true, true), 'local')
  assert.equal(pickEngine(undefined, true, true), 'local')
  assert.equal(pickEngine('', true, true), 'local')
  assert.equal(pickEngine('bogus', true, true), 'local')
  assert.equal(pickEngine('local', true, true), 'local')
  assert.equal(pickEngine('cloud', true, true), 'cloud')
  // Flags are honored independently: disabling one engine never hides the other.
  assert.equal(pickEngine('cloud', true, false), 'local')
  assert.equal(pickEngine('cloud', false, true), 'cloud')
  assert.equal(pickEngine('local', false, true), 'cloud')
  assert.equal(pickEngine('local', true, false), 'local')
  assert.equal(pickEngine('local', false, false), null)
  assert.deepEqual(availableEngines(true, true), ['local', 'cloud'])
  assert.deepEqual(availableEngines(false, true), ['cloud'])
  assert.deepEqual(availableEngines(true, false), ['local'])
  assert.deepEqual(availableEngines(false, false), [])
  assert.equal(engineAllowed('local', true, false), true)
  assert.equal(engineAllowed('cloud', true, false), false)
  assert.equal(engineAllowed('cloud', false, true), true)
})

test('online speech explains processing and asks for consent on every launch only for cloud', () => {
  const en = onlineConsent('cloud', false)
  const ar = onlineConsent('cloud', true)
  assert.equal(en, onlineExplanation(false))
  assert.match(en, /online/i)
  assert.match(ar, /الإنترنت/)
  assert.equal(onlineConsent('local', false), '')
  assert.equal(onlineConsent('local', true), '')
  // Consent is returned as a fresh prompt each time; there is no remembered online approval.
  assert.equal(onlineConsent('cloud', false), en)
  assert.match(onlineNote(false), /Never selected automatically/i)
  assert.match(privateNote(false), /stays on the phone/i)
  assert.match(onlineNote(true), /مش هيشتغل تلقائيًا/)
})

test('permission and missing-model errors are distinct and separated by engine flags', () => {
  const status = { ...emptyVoiceStatus, installed: false, online: false }
  const model = voiceErrorForEngine('local', status, true, true, false)
  const online = voiceErrorForEngine('cloud', status, true, true, false)
  const permission = voiceErrorMessage('permission', false)
  const arabicPermission = voiceErrorMessage('permission', true)
  const arabicModel = voiceErrorMessage('model', true)
  assert.match(model, /private speech model is not installed/i)
  assert.match(model, /Install model/i)
  assert.match(online, /Android speech recognition is unavailable/i)
  assert.match(permission, /Microphone permission/i)
  assert.match(permission, /Settings/i)
  assert.notEqual(permission, model)
  assert.notEqual(permission, online)
  assert.match(arabicPermission, /الميكروفون/)
  assert.match(arabicPermission, /الإعدادات/)
  assert.match(arabicModel, /الموديل/)
  assert.notEqual(arabicPermission, arabicModel)
  assert.equal(voiceErrorForEngine('local', { ...status, installed: true }, true, false, false), '')
  assert.equal(voiceErrorForEngine('cloud', { ...status, online: true }, false, true, false), '')
  assert.match(voiceErrorForEngine('cloud', status, false, false, false), /turned off/i)
  assert.match(voiceErrorForEngine('local', status, false, true, false), /turned off/i)
  assert.match(voiceErrorMessage('too_short', false), /too short/i)
  assert.match(voiceErrorMessage('disabled', true), /مقفول/)
  assert.equal(new Set([voiceErrorMessage('permission', false), voiceErrorMessage('model', false)]).size, 2)
})

test('status and failure payloads parse defensively', () => {
  const parsed = parseStatus(
    JSON.stringify({
      installed: true,
      installing: true,
      percent: 140,
      permission: 'granted',
      online: true,
      localEnabled: true,
      cloudEnabled: false,
      capturing: true,
      transcribing: false,
    }),
  )
  assert.equal(parsed.installed, true)
  assert.equal(parsed.installing, true)
  assert.equal(parsed.percent, 100)
  assert.equal(parsed.permission, 'granted')
  assert.equal(parsed.online, true)
  assert.equal(parsed.capturing, true)
  const defaults = parseStatus('')
  assert.equal(defaults.installed, false)
  assert.equal(defaults.localEnabled, true)
  assert.equal(defaults.cloudEnabled, false)
  assert.equal(defaults.capturing, false)
  assert.equal(parseStatus(JSON.stringify({ percent: -5 })).percent, 0)
  assert.deepEqual(parseFailure(JSON.stringify({ code: 'permission', message: 'x' })), {
    code: 'permission',
    message: 'x',
  })
  assert.equal(parseFailure(JSON.stringify({ code: 'model' })).code, 'model')
  assert.equal(parseFailure('').code, 'speech')
  assert.equal(parseFailure(JSON.stringify({ message: 'no code' })).code, 'speech')
})

test('mocked native events deliver text, errors, progress, status and cancellation', () => {
  const target = new EventTarget()
  const texts: string[] = []
  const errors: VoiceFailure[] = []
  const statuses: number[] = []
  const progress: number[] = []
  let cancels = 0
  const stop = subscribeVoice(target, {
    onText: (text) => texts.push(text),
    onError: (failure) => errors.push(failure),
    onCancel: () => cancels++,
    onStatus: (status) => {
      statuses.push(status.percent)
      if (status.capturing) texts.push(status.capturing ? 'capturing' : '')
    },
    onProgress: (percent) => progress.push(percent),
  })
  target.dispatchEvent(
    new CustomEvent('rdvoicestatus', { detail: JSON.stringify({ capturing: true, percent: 0 }) }),
  )
  target.dispatchEvent(new CustomEvent('rdvoiceprogress', { detail: JSON.stringify({ percent: 42 }) }))
  target.dispatchEvent(new CustomEvent('rdvoiceprogress', { detail: '55.6' }))
  target.dispatchEvent(new CustomEvent('rdvoiceprogress', { detail: 'not-a-number' }))
  target.dispatchEvent(new CustomEvent('rdvoice', { detail: '  ساع بكر  ' }))
  target.dispatchEvent(new CustomEvent('rdvoice', { detail: '   ' }))
  target.dispatchEvent(
    new CustomEvent('rdvoiceerror', { detail: JSON.stringify({ code: 'permission', message: 'denied' }) }),
  )
  target.dispatchEvent(new CustomEvent('rdvoiceerror', { detail: 'model' }))
  target.dispatchEvent(new CustomEvent('rdvoicecancel', { detail: null }))
  target.dispatchEvent(
    new CustomEvent('rdvoicestatus', { detail: JSON.stringify({ installed: true, percent: 100 }) }),
  )
  assert.deepEqual(texts, ['capturing', '  ساع بكر  '])
  assert.deepEqual(errors, [
    { code: 'permission', message: 'denied' },
    { code: 'model', message: 'model' },
  ])
  assert.deepEqual(progress, [42, 56])
  assert.equal(cancels, 1)
  assert.deepEqual(statuses, [0, 100])
  stop()
  target.dispatchEvent(new CustomEvent('rdvoice', { detail: 'ignored' }))
  target.dispatchEvent(new CustomEvent('rdvoiceerror', { detail: JSON.stringify({ code: 'empty' }) }))
  target.dispatchEvent(new CustomEvent('rdvoicecancel'))
  assert.deepEqual(texts, ['capturing', '  ساع بكر  '])
  assert.equal(errors.length, 2)
  assert.equal(cancels, 1)
})

test('dictation text only appends to the editable draft and is bounded', () => {
  assert.equal(appendDraft('', 'gym tomorrow'), 'gym tomorrow')
  assert.equal(appendDraft('gym tomorrow', ' at 18:00 '), 'gym tomorrow at 18:00')
  assert.equal(appendDraft('existing', '   '), 'existing')
  assert.equal(appendDraft('', '   '), '')
  const long = 'x'.repeat(4000)
  assert.equal(appendDraft('draft', long).length, 3200)
  assert.equal(appendDraft('y'.repeat(3190), 'x'.repeat(20)).length, 3200)
  assert.equal(appendDraft('y'.repeat(3190), 'tail'), 'y'.repeat(3190) + ' tail')
})

test('privacy, quiet mode and push-to-talk independently gate dictation acceptance', () => {
  assert.equal(canDictate(false, false, true, true), true)
  assert.equal(canDictate(true, false, true, true), false)
  assert.equal(canDictate(false, true, true, true), false)
  assert.equal(canDictate(false, false, false, true), false)
  assert.equal(canDictate(false, false, true, false), false)
})

test('offline Egyptian defaults to the wider audio window and keeps a fast option', () => {
  assert.equal(dictationProfile('ar-EG', ''), 'wide')
  assert.equal(speechHeader('ar-EG', 'wide'), 2)
  assert.equal(speechHeader('ar-EG', 'fast'), 0)
  assert.equal(speechHeader('en-US', 'wide'), 1)
})

# Local Egyptian Arabic dictation

Both apps use the same 574,041,195-byte [Drone Transcripter 4 Q5_0](https://huggingface.co/AbdelrhmanX2/drone-transcripter-4) model from AbdelrhmanX2, based on Whisper large-v3-turbo. See the accompanying Apache 2.0 license for the model and the MIT licenses for Whisper and whisper.cpp. Model revision 90ead10455b226e6c852eabeaebafa51ce592216, SHA-256 81bf7d4a5b58748516f7b432a512b78529d41d246185b71d7c421cc4871a3912. RUSTYDAY verifies downloaded weights before use. Model downloads are separate from installation and sync. The file lives under voice-egy-4/egy-q5.bin in the Windows app local data directory or Android no-backup storage.

## Usage

Choose Assistant → Dictate → Egyptian Arabic · Offline. On a fresh install, select Install model and wait for verification. Press Start recording, speak for up to 15 seconds and press Done. The draft is editable. Use Cancel to discard a recording. Keep the app in the foreground until it finishes. Audio stays in memory on the local path. Choosing an online engine on Android prompts for confirmation each time. The online speech service may process audio remotely. Sending the resulting text to an AI provider is a separate action.

A dedicated process runs a CPU-only whisper.cpp decoder for each request. Windows passes 16 kHz mono signed 16-bit PCM through a pipe and collects only text on stdout. The helper uses AVX2, FMA and F16C. Android binds to an app-private process, loads an ARM64 or x86-64 library and exits the worker on unbind. The faster ARM64 library requires half-precision and dot-product support. At idle, neither process needs to hold model weights.

## Rebuild

The source archive includes built helpers so ordinary application builds can run without compiling C++. To rebuild them use a Windows x64 environment with CMake, Ninja, MinGW-w64 and the Android NDK. From this directory run the following and then rebuild the apps.

~~~powershell
.\Build.ps1 -Ndk 'C:\Android\ndk\28.2.13676358'
~~~

The CMake project pins the [whisper.cpp v1.8.3 source](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.8.3) by SHA-256. For offline builds, pass -WhisperSource with the path to an extracted copy of that release. The separate speech/build directory is intermediate output.

## Choosing a decoding mode

Version 0.11 uses **Accuracy first** by default for Egyptian Arabic. It increases the analysis window to at least 450 encoder frames and allows 160 frames of padding. **Faster draft** retains the earlier minimum of 192 frames and 64 frames of padding. English uses the shorter window. Both options use exactly one installed pack and one pass per recording. The local selection persists on the current device.

## Egyptian Arabic evaluation

We compared both settings on 26 public [ArzEn development clips](https://huggingface.co/datasets/marioraafat10/arzen-clean) from 13 speakers. The two batches used the first and second eligible utterance from each participant in speaker order. Eligible clips were 3–7.8 seconds long and contained at least six words. Alternating speakers contributed mixed utterances with 1–3 Latin-script words or Arabic-only utterances. This small development sample is useful for regression testing. It does not predict accuracy on any individual phone.

| Measure | Faster draft | Accuracy first |
|---|---:|---:|
| Word edits over 278 reference words | 84 (30.2%) | 81 (29.1%) |
| Arabic word edits over 257 Arabic-script words | 78 (30.4%) | 77 (30.0%) |
| Character edits over 1,052 normalized characters | 167 (15.9%) | 129 (12.3%) |
| Character edits over 924 Arabic letters | 124 (13.4%) | 110 (11.9%) |

The wider window reduced word errors on 11 clips, tied on eight and increased them on seven. Error rates use summed edit distance divided by summed reference length. We lowercased Latin letters, folded common alif, final ya and ta marbuta variants, removed punctuation and excluded spaces for character scores. The Arabic word metric keeps words containing Arabic letters. Spelling and word spacing affect these scores. Every draft remains editable.

The installed Egyptian pack performed better on this comparison than the [dialectal v2 Q5_0 alternative](https://huggingface.co/JoaoZaokk/whisper-large-v3-turbo-arabic-dialectal-v2-ggml), which made 307 normalized character edits in fast mode and 317 in wide mode. Only the Egyptian pack is used. No speech dataset, personal recordings, transcriptions or model weights are included in the repository.

## Inference since 0.10

The CPU decoder uses one context and a single segment with no prompt history. The generated source adaptation in prepare.py binds a streaming reader to the encoder graph. Every encoder layer waits for the previous one. Six matrix buffers are reused for all 32 layers. Weights are expanded from Q5_0 into Q8_0 as each layer is read. The original integer values and scale are preserved. The installed model is unchanged. Windows uses the bundled CPU matrix kernels with the additional notice in LICENSE-sgemm.txt. The amount of audio work scales with speech duration and includes padding for the final word.

A silence check runs before launching a decoder. On Android a temporary read-only shared memory region carries the samples without inflating the Binder message for a long recording. Closing the mappings releases the region. Windows sends audio through a local pipe. A repeated-token check stops some greedy decoding loops in clipped commands. Repeated words and unfinished phrases still need review.

## Test scope

A synthetic Egyptian Arabic recording containing JavaScript and a six-to-seven time range exercised both native decoders. The Android test checks the fixture hash before decoding. Neither test uses a microphone. Physical microphone quality, accents, very noisy rooms and recognition over a full day remain unmeasured. The web tests use a generated audio signal and a simulated Windows IPC endpoint or simulated Android events. The two tests cover draft insertion and cancellation separately from native model inference.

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

## Inference since 0.10

The CPU decoder uses one context and a single segment with no prompt history. The generated source adaptation in prepare.py binds a streaming reader to the encoder graph. Every encoder layer waits for the previous one. Six matrix buffers are reused for all 32 layers. Weights are expanded from Q5_0 into Q8_0 as each layer is read. The original integer values and scale are preserved. The installed model is unchanged. Windows uses the bundled CPU matrix kernels with the additional notice in LICENSE-sgemm.txt. The amount of audio work scales with speech duration and includes padding for the final word.

A silence check runs before launching a decoder. On Android a temporary read-only shared memory region carries the samples without inflating the Binder message for a long recording. Closing the mappings releases the region. Windows sends audio through a local pipe. A repeated-token check stops some greedy decoding loops in clipped commands. Repeated words and unfinished phrases still need review.

## Test scope

A synthetic Egyptian Arabic recording containing JavaScript and a six-to-seven time range exercised both native decoders. The Android test checks the fixture hash before decoding. Neither test uses a microphone. Physical microphone quality, accents, very noisy rooms and recognition over a full day remain unmeasured. The web tests use a generated audio signal and a simulated Windows IPC endpoint or simulated Android events. The two tests cover draft insertion and cancellation separately from native model inference.

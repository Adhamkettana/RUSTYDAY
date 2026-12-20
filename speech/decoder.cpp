// Both clients pass at most 15 seconds of 16 kHz mono PCM. No file or network input for audio.
#include "whisper.h"
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <memory>
#include <string>
#include <vector>
#ifdef __ANDROID__
#include <jni.h>
#if defined(__aarch64__)
#include <sys/auxv.h>
#include <asm/hwcap.h>
#endif
#else
#include <fcntl.h>
#include <io.h>
#endif

extern "C" void rd_set_window(int);
static bool decode(const char *path, const std::vector<int16_t>& pcm, bool english, bool wide, std::string& text) {
    if (pcm.size() < 1600 || pcm.size() > 240000) return false;
    if (std::none_of(pcm.begin(),pcm.end(),[](int sample){return std::abs(sample)>100;})) return true;
    whisper_log_set([](ggml_log_level,const char*,void*){}, nullptr);
    const int actual=int((pcm.size()+319)/320);
    const int frames=wide?std::max(450,actual+160):std::max(192,actual+64);
    rd_set_window(frames);
    auto params = whisper_context_default_params();
    params.use_gpu = false;
    std::unique_ptr<whisper_context, decltype(&whisper_free)> ctx(
        whisper_init_from_file_with_params(path,params),whisper_free);
    if (!ctx) return false;
    std::vector<float> floats;
    floats.reserve(pcm.size());
    for(auto v: pcm) floats.push_back(v / 32768.f);
    auto p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.print_progress = p.print_realtime = p.print_timestamps = p.print_special = false;
    p.language = english ? "en" : "ar";
    p.translate = false;
    p.no_timestamps = p.no_context = p.single_segment = true;
    p.greedy.best_of = 1;
    #ifdef __ANDROID__
    p.n_threads = 4;
#else
    p.n_threads = 6;
#endif
    p.temperature_inc = 0;
    p.max_tokens = 128;
    // Bound encoder work for short commands, allowing silence after the final word.
    p.audio_ctx = frames;
    if(whisper_full(ctx.get(), p, floats.data(), int(floats.size())) != 0) return false;
    for(int i=0;i<whisper_full_n_segments(ctx.get());++i){
        text += whisper_full_get_segment_text(ctx.get(), i);
    }
    return text.size() <= 6400;
}
#ifdef __ANDROID__
#ifndef RD_FAST_ARM
extern "C" JNIEXPORT jboolean JNICALL
Java_app_rustyday_planner_VoiceWorker_canAccelerate(JNIEnv*, jobject) {
#if defined(__aarch64__)
    const auto mask = HWCAP_ASIMDDP | HWCAP_ASIMDHP | HWCAP_FPHP;
    return (getauxval(AT_HWCAP) & mask) == mask;
#else
    return false;
#endif
}
#define RD_DECODE Java_app_rustyday_planner_VoiceWorker_decode
#else
#define RD_DECODE Java_app_rustyday_planner_VoiceWorker_decodeFast
#endif
extern "C" JNIEXPORT jbyteArray JNICALL
RD_DECODE(JNIEnv* env, jobject, jstring path, jshortArray input, jboolean english, jboolean wide) {
    const auto n = env->GetArrayLength(input);
    if(n<1600 || n>240000) return nullptr;
    std::vector<int16_t> pcm(n);
    env->GetShortArrayRegion(input,0,n,pcm.data());
    const char* file = env->GetStringUTFChars(path,nullptr);
    if(!file) return nullptr;
    std::string text;
    bool ok = false;
    try { ok = decode(file,pcm,english,wide,text); } catch(...) {}
    env->ReleaseStringUTFChars(path,file);
    if(!ok) return nullptr;
    auto result = env->NewByteArray((jsize)text.size());
    if(result) env->SetByteArrayRegion(result,0,(jsize)text.size(),reinterpret_cast<const jbyte*>(text.data()));
    return result;
}
#else
int main(int argc,char** argv) {
    _setmode(_fileno(stdin),_O_BINARY);
    _setmode(_fileno(stdout),_O_BINARY);
    std::vector<int16_t> pcm(240001);
    auto n = std::fread(pcm.data(),1,pcm.size()*2,stdin);
    if (n%2 || std::ferror(stdin)) return 2;
    pcm.resize(n/2);
    std::string text;
    if(!decode("egy-q5.bin",pcm,argc>=2 && std::string(argv[1])=="en",argc==3 && std::string(argv[2])=="wide",text)) return 3;
    std::fwrite(text.data(),1,text.size(),stdout);
    return 0;
}
#endif

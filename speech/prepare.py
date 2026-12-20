"""Adapt only the verified whisper.cpp 1.8.3 CPU source into the build directory."""
from pathlib import Path
import sys
source,out=map(Path,sys.argv[1:])
s=source.read_text(encoding='utf8')
def replace(a,b,count=1):
    global s
    if s.count(a)!=count:
        raise ValueError("Incompatible whisper.cpp source: "+a[:45])
    s=s.replace(a,b,1)
replace('struct whisper_context {','''#include "stream.hpp"
struct whisper_context {
    rd_reader reader;
    std::vector<rd_layer> layers;
''')
replace('    const int n_audio_layer = hparams.n_audio_layer;\n    const int n_text_layer  = hparams.n_text_layer;\n\n    const size_t n_tensors', '''    const int n_audio_layer = hparams.n_audio_layer;
    const int n_text_layer  = hparams.n_text_layer;
    if (n_audio_layer!=32 || wtype!=GGML_TYPE_Q5_0 || wctx.params.use_gpu) return false;
    wctx.layers.resize(n_audio_layer);
    for(int i=0;i<n_audio_layer;++i) {
        wctx.layers[i].reader=&wctx.reader;
        wctx.layers[i].index=i;
    }

    const size_t n_tensors''')
replace('        ggml_op op = ASR_TENSOR_INFO.at(type);','''        if(system==ASR_SYSTEM_ENCODER && meta->type==GGML_TYPE_Q8_0 && layer>0){
            auto key=ASR_TENSOR_NAMES.at(system).at(type);
            auto * t=model.tensors.at(format(key,0));
            model.tensors[format(key,layer)]=t;
            return t;
        }
        ggml_op op = ASR_TENSOR_INFO.at(type);''')
start=s.index("auto & layer = model.layers_encoder[i];")
end=s.index("auto & layer = model.layers_decoder[i];",start)
chunk=s[start:end]
if chunk.count('ctx, wtype, n_audio_state')+chunk.count('ctx, wtype, 4*n_audio_state')!=6: raise ValueError('encoder shape')
chunk=chunk.replace('ctx, wtype, n_audio_state','ctx, GGML_TYPE_Q8_0, n_audio_state').replace('ctx, wtype, 4*n_audio_state','ctx, GGML_TYPE_Q8_0, 4*n_audio_state')
s=s[:start]+chunk+s[end:]
replace('            const size_t bpe = ggml_type_size(ggml_type(ttype));','''            if(tensor->type==GGML_TYPE_Q8_0){
                int il=-1;
                if(ttype!=GGML_TYPE_Q5_0 || sscanf(name.c_str(),"encoder.blocks.%d.",&il)!=1 ||
                   il<0 || il>=n_audio_layer || nelements<=0 || nelements%32!=0) return false;
                auto & f=*static_cast<std::ifstream*>(loader->context);
                const auto pos=f.tellg();
                if(pos<0)return false;
                const size_t blocks=size_t(nelements)/32;
                wctx.layers[il].weights.push_back({tensor,pos,blocks});
                f.seekg(blocks*22,std::ios::cur);
                if(!f)return false;
                ++model.n_loaded;
                continue;
            }
            const size_t bpe = ggml_type_size(ggml_type(ttype));''',2)
replace('        const auto & layer = model.layers_encoder[il];','''        const auto & layer = model.layers_encoder[il];
        inpL=ggml_map_custom1_inplace(ctx0,inpL,rd_stage,1,&wctx.layers[il]);''')
replace('        ggml_cgraph * gf = whisper_build_graph_encoder(wctx, wstate);','''        wctx.reader.consumed=0;
        ggml_cgraph * gf = whisper_build_graph_encoder(wctx, wstate);''')
replace('    // cross\n    {\n        auto & sched = wstate.sched_cross.sched;', '''    if(wctx.reader.failed || wctx.reader.consumed!=(int)wctx.layers.size()) return false;
    // cross
    {
        auto & sched = wstate.sched_cross.sched;''')
replace('        ctx->path_model = path_model;','''        ctx->path_model = path_model;
        ctx->reader.file.open(path_model,std::ios::binary);
        if(rd_ctx>=100 && rd_ctx<=ctx->model.hparams.n_audio_ctx)
            ctx->model.hparams.n_audio_ctx=rd_ctx;''')
# No prompts, beam search or context replay. The initial batch holds four
# control tokens, then one token at a time. Keep the original KV limits.
replace('    state->logits.reserve(ctx->vocab.n_vocab * ctx->model.hparams.n_text_ctx);',
        '    state->logits.reserve(ctx->vocab.n_vocab * 8);')
replace('                    const int n_tokens = hparams.n_text_ctx;', '                    const int n_tokens = std::min(8, hparams.n_text_ctx);')
replace('                        // end of segment\n                        if (token.id == whisper_token_eot(ctx)', '''                        if (int keep=rd_loop(decoder.sequence.tokens)) {
                            result_len=keep;
                            seek_delta=100*WHISPER_CHUNK_SIZE;
                            completed=true;
                            continue;
                        }
                        // end of segment
                        if (token.id == whisper_token_eot(ctx)''')
out.write_text(s,encoding='utf8')

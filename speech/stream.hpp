// RUSTYDAY modifications for the pinned Q5_0 model, CPU, one context and one segment.
// A graph dependency loads the next layer only after its predecessor finishes.
// Float biases and normalizations stay resident. Six matrix buffers are reused.
struct rd_piece {
    ggml_tensor *target;
    std::streamoff offset;
    size_t blocks;
};
struct rd_reader {
    std::ifstream file;
    std::vector<uint8_t> packed, expanded;
    int consumed=0;
    bool failed=false;
    bool load(const rd_piece& p) {
        const size_t n=p.blocks;
        if(n==0 || n>2097152 || ggml_nbytes(p.target)!=n*34) return false;
        packed.resize(n*22);
        file.seekg(p.offset);
        if(!file.read(reinterpret_cast<char*>(packed.data()),packed.size())) return false;
        const bool host=ggml_backend_buffer_is_host(p.target->buffer);
        if(!host) expanded.resize(n*34);
        auto dst=host?static_cast<uint8_t*>(p.target->data):expanded.data();
        // Q5_0 is a half scale and 32 signed integers in [-16,15]. Preserve
        // both exactly in Q8_0, avoiding repeated unpacking for every frame.
        for(size_t i=0;i<n;++i){
            const uint8_t* b=packed.data()+22*i;
            auto d=dst+34*i;
            d[0]=b[0];d[1]=b[1];
            uint32_t high;
            memcpy(&high,b+2,4);
            for(unsigned j=0;j<16;++j){
                const int pair=b[6+j];
                d[2+j]=uint8_t((pair&15)+((high>>j)&1)*16-16);
                d[18+j]=uint8_t((pair>>4)+((high>>(j+16))&1)*16-16);
            }
        }
        if(!host) ggml_backend_tensor_set(p.target,dst,0,n*34);
        return true;
    }
};
struct rd_layer {
    rd_reader *reader=nullptr;
    int index=0;
    std::vector<rd_piece> weights;
};
static void rd_stage(ggml_tensor*,const ggml_tensor*,int ith,int,void* userdata){
    if(ith!=0) return;
    auto & layer=*static_cast<rd_layer*>(userdata);
    auto & r=*layer.reader;
    if(r.failed)return;
    if(r.consumed!=layer.index||layer.weights.size()!=6){r.failed=true;return;}
    for(const auto & p:layer.weights){
        if(!r.load(p)){r.failed=true;return;}
    }
    ++r.consumed;
}
static thread_local int rd_ctx=0;
extern "C" void rd_set_window(int frames) {rd_ctx=frames;}

// Stop a runaway greedy loop on a clipped command. Leave deliberate double
// phrases and ordinary repetition in the draft. Limit this to high token rates.
template<class Tokens> static int rd_loop(const Tokens& tokens) {
    const int n=static_cast<int>(tokens.size());
    if(n<24 || n<(rd_ctx-64)*8/50)return 0;
    for(int width=4;width<=32 && width*3<=n;++width){
        bool repeat=true;
        for(int j=1;j<=width*2;++j){
            if(tokens[n-j].id!=tokens[n-j-width].id){repeat=false;break;}
        }
        if(repeat)return n-width*2;
    }
    return 0;
}

param([string]$Ndk, [string]$WhisperSource, [string]$BuildDir="$PSScriptRoot/build", [string[]]$Targets=@("windows","arm64-v8a","arm64-fast","x86_64"))
$ErrorActionPreference="Stop"
foreach($arch in $Targets){
    $dir = Join-Path $BuildDir $arch
    $abi=$arch
    $lib='librdvoice.so'
    if($arch -eq 'arm64-fast'){ $abi='arm64-v8a'; $lib='librdvoice_fast.so' }
    $options = @("-DCMAKE_BUILD_TYPE=Release")
    if($WhisperSource){$options+="-DFETCHCONTENT_SOURCE_DIR_WHISPER_SRC=$($WhisperSource.Replace('\','/'))"}
    if($arch -ne 'windows'){
        if($arch -eq 'arm64-fast'){ $options+=@("-DRD_FAST_ARM=ON","-DGGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16") }
        $options += @("-DCMAKE_TOOLCHAIN_FILE=$($Ndk.Replace('\','/'))/build/cmake/android.toolchain.cmake","-DANDROID_ABI=$abi","-DANDROID_PLATFORM=android-29","-DANDROID_STL=c++_static")
    }
    cmake -S $PSScriptRoot -B $dir -G Ninja @options
    if($LASTEXITCODE){throw "Configure failed for $arch"}
    cmake --build $dir --target rdvoice --parallel 4
    if($LASTEXITCODE){throw "Build failed for $arch"}
    if($arch -eq 'windows'){
        Copy-Item "$dir/rdvoice.exe" "$PSScriptRoot/../desktop/src-tauri/rdvoice.exe"
    }else{
        $jni = "$PSScriptRoot/../android/app/src/main/jniLibs/$abi"
        New-Item -ItemType Directory -Force -Path $jni | Out-Null
        Copy-Item "$dir/$lib" $jni
    }
}

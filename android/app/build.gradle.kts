plugins {
    id("com.android.application")
}
android {
    namespace = "app.rustyday.planner"
    compileSdk = 37
    defaultConfig {
        applicationId = "app.rustyday.planner"
        minSdk = 29
        ndk { abiFilters += listOf("arm64-v8a","x86_64") }
        targetSdk = 37
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        versionCode = 11
        versionName = "0.11.0"
    }
    sourceSets.getByName("androidTest").assets.srcDir("../../desktop/fixtures")
    sourceSets.getByName("main").assets.srcDir("../../desktop/dist")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
dependencies {
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("io.github.dokar3:quickjs-kt-android:1.0.5")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment-ktx:1.8.9")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250107")
}

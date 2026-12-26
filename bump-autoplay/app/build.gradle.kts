plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.duckpilot"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.duckpilot"
        minSdk = 30
        targetSdk = 34
        versionCode = 7
        versionName = "1.6"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions.unitTests.all {
        it.maxParallelForks = 4
        it.testLogging.showStandardStreams = true
    }
}

kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }

dependencies { testImplementation("junit:junit:4.13.2") }

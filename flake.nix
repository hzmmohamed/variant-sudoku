{
  description = "Cellmates: collaborative, touch-first variant sudoku";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs = {nixpkgs, ...}: let
    system = "x86_64-linux";
    pkgs = import nixpkgs {
      inherit system;
      # The Android SDK is unfree.
      config.allowUnfreePredicate = _: true;
      config.android_sdk.accept_license = true;
    };

    # Pins from react-native 0.88's gradle/libs.versions.toml (Expo SDK 58),
    # copied from routelab-monorepo's mobile toolchain.
    android = pkgs.androidenv.composeAndroidPackages {
      platformVersions = ["36" "37"];
      buildToolsVersions = ["37.0.0" "36.0.0" "35.0.0"];
      includeNDK = true;
      ndkVersions = ["27.1.12297006"];
      cmakeVersions = ["3.22.1"];
      platformToolsVersion = "36.0.0";
      includeEmulator = false;
      includeSystemImages = false;
      includeSources = false;
    };
    sdk = "${android.androidsdk}/libexec/android-sdk";
  in {
    devShells.${system} = {
      default = pkgs.mkShell {
        packages = [pkgs.nodejs_24 pkgs.pnpm];
      };

      # Android builds: nix develop --profile .direnv/mobile-profile .#mobile
      # (--profile keeps the unfree SDK, which isn't in cache.nixos.org, safe from GC).
      mobile = pkgs.mkShell {
        # ccache: CI puts it in front of the NDK clang (.github/actions/android-runner).
        packages = [pkgs.nodejs_24 pkgs.pnpm pkgs.jdk17 android.androidsdk pkgs.ccache];
        ANDROID_HOME = sdk;
        ANDROID_SDK_ROOT = sdk;
        JAVA_HOME = pkgs.jdk17.home;
        # Gradle's aapt2 from Maven is linked for an FHS system; use the SDK's.
        GRADLE_OPTS = "-Dorg.gradle.project.android.aapt2FromMavenOverride=${sdk}/build-tools/37.0.0/aapt2";
      };
    };
  };
}

# F-Droid

## Our own repo (live)

`release.yml` rebuilds it on every merge to `main` with
`scripts/fdroid-repo.sh`: the release APK, the app metadata in `metadata/`,
and an index signed with the app's release key. It uploads them to the R2
bucket `cellmates-fdroid`, which the room server's Worker serves:

- Landing page: https://variantsudoku-rooms-prod-elid2pbayxgr46go.hzmmohamed.workers.dev/fdroid/
- Repo: https://variantsudoku-rooms-prod-elid2pbayxgr46go.hzmmohamed.workers.dev/fdroid/repo (the fingerprint is on the landing page; it's the
  APK signer's SHA-256)

Only the newest version is in the index (`archive_older: 0`); older APKs
stay on GitHub releases. Older APK objects also stay in the bucket (about
55 MB each); clear them now and then if the bucket grows.

To try the script locally (fdroidserver + a JDK; any throwaway PKCS12 key):

```sh
VS_KEYSTORE_B64=$(base64 -w0 test.p12) VS_KEYSTORE_PASSWORD=… VS_KEY_ALIAS=… VS_KEY_PASSWORD=… \
  nix shell nixpkgs#fdroidserver nixpkgs#jdk17 -c scripts/fdroid-repo.sh <apk dir> /tmp/site https://example.org
```

## The official repo (later)

The official F-Droid repo builds every app from source on its own servers
and doesn't accept prebuilt binaries. What stands in the way, and the plan:

1. **Prebuilt native libraries in npm packages.**
   - `@shopify/react-native-skia` ships prebuilt Skia libraries. Those must
     be built from Skia's source in the recipe (`srclibs` + the package's
     own build scripts).
   - `react-native-webrtc` pulls a prebuilt libwebrtc AAR. It needs the same
     treatment, or a WebRTC build F-Droid already accepts.
   - React Native and Hermes come from Maven Central, which F-Droid accepts.
2. **The build recipe** (an fdroiddata `metadata/io.github.hzmmohamed.cellmates.yml`):
   - Node and pnpm in `sudo:`.
   - `pnpm install --frozen-lockfile`, then `expo prebuild`, then Gradle `assembleRelease`.
   - `scandelete` for the prebuilt libraries that are rebuilt from source.
   - `AutoUpdateMode: Version`, with tags `v%v`.
3. **Reproducible builds.** F-Droid can publish *our* signed APK when its
   own build matches it byte for byte (`Binaries:` + `AllowedAPKSigningKeys:`
   in the recipe). That needs deterministic JS bundling and native builds.
   Worth trying, because existing users then update across repos without
   reinstalling.
4. **Anti-features to declare:** probably none. The room server is free
   software in this repo and can be self-hosted. TURN on the default server
   uses Cloudflare (`NonFreeNet` is arguable; F-Droid reviewers decide).

The description, summary and categories in `metadata/` are written to be
reused as-is in fdroiddata.

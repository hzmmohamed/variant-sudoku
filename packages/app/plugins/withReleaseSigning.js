/**
 * Expo config plugin: sign release builds with our own key when the
 * environment provides one (CI), otherwise keep Expo's debug signing.
 *
 *   VS_KEYSTORE           path to the .jks file
 *   VS_KEYSTORE_PASSWORD  store password
 *   VS_KEY_ALIAS          key alias
 *   VS_KEY_PASSWORD       key password
 *
 * A stable key matters: Android refuses to update an app signed with a
 * different key, so every CI build must use the same one.
 */
const { withAppBuildGradle } = require("expo/config-plugins")

const RELEASE_CONFIG = `signingConfigs {
        release {
            if (System.getenv("VS_KEYSTORE")) {
                storeFile file(System.getenv("VS_KEYSTORE"))
                storePassword System.getenv("VS_KEYSTORE_PASSWORD")
                keyAlias System.getenv("VS_KEY_ALIAS")
                keyPassword System.getenv("VS_KEY_PASSWORD")
            }
        }`

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    let gradle = c.modResults.contents
    if (!gradle.includes("VS_KEYSTORE")) {
      gradle = gradle.replace(/signingConfigs \{/, RELEASE_CONFIG)
      // Anchor on buildTypes: signingConfigs (above) has a "release {" too.
      gradle = gradle.replace(
        /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig System.getenv("VS_KEYSTORE") ? signingConfigs.release : signingConfigs.debug',
      )
    }
    c.modResults.contents = gradle
    return c
  })

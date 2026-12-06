// Dynamic layer over app.json: version code from CI (commit count), and
// release signing (plugins/withReleaseSigning.js).
module.exports = ({ config }) => ({
  ...config,
  version: process.env.VS_VERSION_NAME ?? config.version,
  android: {
    ...config.android,
    versionCode: Number(process.env.VS_VERSION_CODE ?? config.android?.versionCode ?? 1),
  },
  plugins: [...(config.plugins ?? []), "./plugins/withReleaseSigning.js"],
})

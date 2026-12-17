// Only for coverage runs: the Angular defaults write no lcov file, which SonarQube needs.
// npx ng test --watch=false --browsers=ChromeHeadless --code-coverage --karma-config karma.coverage.conf.js
module.exports = (config) =>
  config.set({
    frameworks: ['jasmine'],
    plugins: ['karma-jasmine', 'karma-chrome-launcher', 'karma-coverage'].map((name) => require(name)),
    reporters: ['progress', 'coverage'],
    coverageReporter: {
      dir: require('path').join(__dirname, 'coverage'),
      subdir: '.',
      // Paths from the repository root, where the scan runs.
      reporters: [{ type: 'lcovonly', projectRoot: '../..' }, { type: 'text-summary' }],
    },
  });

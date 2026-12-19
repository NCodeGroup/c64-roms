// The actionlint that the build-and-test job of .github/workflows/ci.yml runs, with go tool actionlint from this
// folder. Dependabot moves its version (.github/dependabot.yml); each other module is one it needs, at the version
// actionlint's own go.mod requires, and go.sum holds the checksums of them all.
module c64-roms/actionlint

go 1.25.0

tool github.com/rhysd/actionlint/cmd/actionlint

require github.com/rhysd/actionlint v1.7.12 // indirect
require github.com/bmatcuk/doublestar/v4 v4.10.0 // indirect
require github.com/clipperhouse/uax29/v2 v2.7.0 // indirect
require github.com/fatih/color v1.19.0 // indirect
require github.com/mattn/go-colorable v0.1.14 // indirect
require github.com/mattn/go-isatty v0.0.20 // indirect
require github.com/mattn/go-runewidth v0.0.21 // indirect
require github.com/mattn/go-shellwords v1.0.12 // indirect
require github.com/robfig/cron/v3 v3.0.1 // indirect
require go.yaml.in/yaml/v4 v4.0.0-rc.3 // indirect
require golang.org/x/sync v0.20.0 // indirect
require golang.org/x/sys v0.42.0 // indirect

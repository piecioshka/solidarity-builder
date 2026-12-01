<a href='https://infinitered.github.io/solidarity/'><img src='https://github.com/infinitered/solidarity/raw/master/_art/plugin.jpg' align='left' height="60"/></a>

# solidarity-builder

[![cli-available](https://badgen.net/static/cli/available/?icon=terminal)](#cli)
[![node version](https://img.shields.io/node/v/solidarity-builder.svg)](https://www.npmjs.com/package/solidarity-builder)
[![npm version](https://badge.fury.io/js/solidarity-builder.svg)](https://badge.fury.io/js/solidarity-builder)
[![downloads count](https://img.shields.io/npm/dt/solidarity-builder.svg)](https://www.npmjs.com/package/solidarity-builder)
[![size](https://packagephobia.com/badge?p=solidarity-builder)](https://packagephobia.com/result?p=solidarity-builder)
[![license](https://img.shields.io/npm/l/solidarity-builder.svg)](https://piecioshka.mit-license.org)
[![github-ci](https://github.com/piecioshka/solidarity-builder/actions/workflows/ci.yml/badge.svg)](https://github.com/piecioshka/solidarity-builder/actions/workflows/ci.yml)

🔨 Build `.solidarity.json` file using the wizard

![](demo/solidarity-builder.gif)

## Features

- ✅ Build Solidarity config file
- ✅ Use nice CLI wizard (use `enquirer`)
- ✅ 10 validators to use (look at [modules/](https://github.com/piecioshka/solidarity-builder/tree/main/modules))

## CLI

Installation:

```bash
npm install -g solidarity-builder
```

```bash
solidarity-builder
```

Without options it starts an interactive wizard. In scripts and CI (no terminal) pass the modules as options:

```bash
solidarity-builder --modules "Node.js,npm,Git" --out ./config
```

| Option                 | Description                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `-m, --modules <list>` | Comma-separated modules, case-insensitive (see [modules/](https://github.com/piecioshka/solidarity-builder/tree/main/modules)) |
| `-o, --out <dir>`      | Directory for `.solidarity.json` (default: current directory)                                                                  |
| `-f, --force`          | Overwrite an existing `.solidarity.json` without asking                                                                        |
| `--merge`              | Add the modules to an existing `.solidarity.json`                                                                              |
| `-v, --version`        | Print the version                                                                                                              |
| `-h, --help`           | Print the help with the list of modules                                                                                        |

### Existing `.solidarity.json`

The tool never replaces an existing `.solidarity.json` silently, so rules you added by hand are safe:

- the wizard asks `Overwrite it?` (default: no); answering no leaves the file untouched,
- with `--modules` it stops with exit code `2` and leaves the file untouched,
- `--force` overwrites the file (in the wizard and with `--modules`),
- `--merge` keeps the file and adds only the modules it does not have yet; modules already in the file and your other settings stay as they are. The file has to be a JSON object whose `requirements` (if present) maps module names to arrays of rules; otherwise the command exits with code 2 and leaves the file untouched. When every chosen module is already in the file, it prints `Nothing to add` and does not rewrite the file.

If `--out` points to a file instead of a directory, the command exits with code 2. When the file or directory cannot be read or written (e.g. no permission, or `.solidarity.json` is a directory), it prints a one-line error and exits with code 1, with or without `--force` and `--merge`.

## Related

- [test-solidarity](https://github.com/piecioshka/test-solidarity)
- [solidarity-nodejs](https://github.com/piecioshka/solidarity-nodejs)

## License

[The MIT License](https://piecioshka.mit-license.org) @ 2019

const fs = require('fs');
const path = require('path');
const { parseArgs, styleText } = require('util');

const resolve = require('resolve-dir');

const { loadJSON, saveJSON } = require('./helpers/json-helper');
const { listDirectory, createDirectory } = require('./helpers/directory-helper');
const { ignoreCase } = require('./helpers/sort-helper');

const ROOT_PATH = path.join(__dirname, '..');
const MODULES_PATH = path.join(ROOT_PATH, 'modules');
const SOURCE_FILE_PATH = path.join(ROOT_PATH, 'src', '.solidarity.example.json');
const OUTPUT_FILENAME = '.solidarity.json';

const ERROR_CODE_UNKNOWN = 1;
const ERROR_CODE_USAGE = 2;

class UsageError extends Error {}

const OPTIONS = {
    modules: { type: 'string', short: 'm' },
    out: { type: 'string', short: 'o' },
    force: { type: 'boolean', short: 'f' },
    merge: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' }
};

const HELP = `Usage: solidarity-builder [options]

Build a .solidarity.json file. Without --modules it starts an interactive wizard.

Options:
  -m, --modules <list>  Comma-separated modules, e.g. "Node.js,Git" (no wizard)
  -o, --out <dir>       Directory for .solidarity.json (default: current directory)
  -f, --force           Overwrite an existing .solidarity.json without asking
      --merge           Add the modules to an existing .solidarity.json
                        (modules already in the file are kept as they are)
  -v, --version         Print the version
  -h, --help            Print this help

Modules:
  {modules}`;

function color(format, text) {
    return styleText(format, text);
}

async function availableModules() {
    const files = await listDirectory(MODULES_PATH);
    return files
        .filter((file) => file.endsWith('.json') && !file.startsWith('.'))
        .map((file) => file.replace(/\.json$/, ''))
        .sort(ignoreCase);
}

function parseModuleList(list, modules) {
    const selected = list
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    const canonical = (name) =>
        modules.find((module) => module.toLowerCase() === name.toLowerCase());
    const unknown = selected.filter((name) => !canonical(name));

    if (unknown.length > 0) {
        throw new UsageError(
            `Unknown module: ${unknown.join(', ')}. ` +
                `Available: ${modules.join(', ')}`
        );
    }
    return [...new Set(selected.map(canonical))];
}

async function askQuestions(modules) {
    if (!process.stdin.isTTY) {
        throw new UsageError(
            'No terminal for the wizard. Pass modules with --modules, ' +
                'e.g. --modules "Node.js,Git".'
        );
    }

    const { prompt } = require('enquirer');
    const answers = await prompt([
        {
            type: 'input',
            name: 'out',
            message: 'Directory where config file will be created',
            initial: '.'
        },
        {
            type: 'multiselect',
            name: 'modules',
            message: 'Choose modules:',
            choices: modules
        }
    ]);
    return { out: answers.out, modules: answers.modules };
}

async function askOverwrite(file) {
    const { prompt } = require('enquirer');
    const answer = await prompt({
        type: 'confirm',
        name: 'overwrite',
        message: `${file} already exists. Overwrite it?`,
        initial: false
    });
    return answer.overwrite;
}

// Decides what to do with the target file: 'write', 'merge' or 'skip'.
async function existingConfigAction(file, options, confirm = askOverwrite) {
    if (!fs.existsSync(file) || options.force) {
        return 'write';
    }
    if (options.merge) {
        return 'merge';
    }
    if (!options.interactive) {
        throw new UsageError(
            `${file} already exists. Use --force to overwrite it ` +
                'or --merge to add the modules to it.'
        );
    }
    return (await confirm(file)) ? 'write' : 'skip';
}

function loadModules(selectedModules) {
    const requirements = {};
    selectedModules.forEach((name) => {
        requirements[name] = loadJSON(path.join(MODULES_PATH, `${name}.json`));
    });
    return requirements;
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Returns a reason why the config cannot be merged into, or null when it can.
function configShapeError(config) {
    if (!isPlainObject(config)) {
        return 'the file must be a JSON object';
    }
    if (!('requirements' in config)) {
        return null;
    }
    if (!isPlainObject(config.requirements)) {
        return '"requirements" must be an object';
    }
    const invalid = Object.keys(config.requirements).find(
        (name) => !Array.isArray(config.requirements[name])
    );
    return invalid === undefined
        ? null
        : `"requirements.${invalid}" must be an array of rules`;
}

const FS_REASONS = {
    EACCES: 'permission denied',
    EPERM: 'operation not permitted',
    EROFS: 'read-only file system',
    ENOSPC: 'no space left on device',
    EISDIR: 'it is a directory'
};

// Turns a file system error into a one-line message without a stack trace.
function fsError(action, pathname, error) {
    const reason = FS_REASONS[error.code] || error.code || error.message;
    return new Error(`${action} ${pathname}: ${reason}`);
}

// Returns the first existing path (the directory itself or a parent)
// that is not a directory, or null.
function firstFileInPath(directory) {
    let current = directory;
    while (true) {
        let stats;
        try {
            stats = fs.statSync(current);
        } catch (error) {
            stats = null;
        }
        if (stats) {
            return stats.isDirectory() ? null : current;
        }
        const parent = path.dirname(current);
        if (parent === current) {
            return null;
        }
        current = parent;
    }
}

function assertOutDirectory(directory) {
    const file = firstFileInPath(directory);
    if (file) {
        throw new UsageError(`--out must be a directory: ${file} is a file`);
    }
}

// The same error (exit code 1) in every mode: the file system, not the
// command line, is in the way, just like a read-only directory.
function assertNotDirectory(file) {
    let stats;
    try {
        stats = fs.statSync(file);
    } catch (error) {
        return;
    }
    if (stats.isDirectory()) {
        throw fsError('Cannot write', file, { code: 'EISDIR' });
    }
}

async function ensureDirectory(directory) {
    try {
        return await createDirectory(directory);
    } catch (error) {
        throw fsError('Cannot create directory', directory, error);
    }
}

async function saveConfig(file, config) {
    try {
        await saveJSON(file, config);
    } catch (error) {
        throw fsError('Cannot write', file, error);
    }
}

function mergeConfig(file, selectedModules) {
    let content;
    try {
        content = fs.readFileSync(file, 'utf8');
    } catch (error) {
        throw fsError('Cannot read', file, error);
    }
    let config;
    try {
        config = JSON.parse(content);
    } catch (error) {
        throw new UsageError(`Cannot merge into ${file}: ${error.message}`);
    }
    const shapeError = configShapeError(config);
    if (shapeError) {
        throw new UsageError(`Cannot merge into ${file}: ${shapeError}`);
    }
    const requirements = Object.assign({}, config.requirements);
    const fresh = selectedModules.filter((name) => !(name in requirements));
    if (fresh.length === 0) {
        return null;
    }
    Object.assign(requirements, loadModules(fresh));
    return Object.assign(config, { requirements });
}

async function writeConfig(outDirectory, selectedModules, options) {
    const directory = path.resolve(resolve(outDirectory.trim() || '.'));
    const file = path.join(directory, OUTPUT_FILENAME);
    assertOutDirectory(directory);
    assertNotDirectory(file);
    const action = await existingConfigAction(file, options);

    if (action === 'skip') {
        return { file, action };
    }

    if (action === 'merge') {
        const merged = mergeConfig(file, selectedModules);
        if (!merged) {
            return { file, action: 'unchanged' };
        }
        await saveConfig(file, merged);
        return { file, action };
    }

    if (await ensureDirectory(directory)) {
        console.log(
            `${color('yellow', '✔')} ${color('bold', 'Create directory')}: ${directory}`
        );
    }

    const config = Object.assign(loadJSON(SOURCE_FILE_PATH), {
        requirements: loadModules(selectedModules)
    });
    await saveConfig(file, config);
    return { file, action };
}

async function main(argv) {
    const { values } = parseArgs({ args: argv, options: OPTIONS });
    const modules = await availableModules();

    if (values.help) {
        console.log(HELP.replace('{modules}', modules.join(', ')));
        return;
    }
    if (values.version) {
        console.log(require('../package.json').version);
        return;
    }

    if (values.force && values.merge) {
        throw new UsageError('Use either --force or --merge, not both');
    }

    const interactive = values.modules === undefined;
    const answers =
        interactive
            ? await askQuestions(modules)
            : {
                  out: values.out || '.',
                  modules: parseModuleList(values.modules, modules)
              };

    if (answers.modules.length === 0) {
        throw new UsageError('Please select at least one module');
    }

    const { file, action } = await writeConfig(answers.out, answers.modules, {
        force: values.force,
        merge: values.merge,
        interactive
    });
    if (action === 'unchanged') {
        console.log(
            `${color('yellow', '✔')} ${color('bold', 'Nothing to add')}, ` +
                `${file} already has: ${answers.modules.join(', ')}`
        );
        return;
    }
    const messages = {
        write: 'Create config file at',
        merge: 'Add modules to config file at',
        skip: 'Nothing written, kept existing file'
    };
    console.log(
        `${color('yellow', '✔')} ${color('bold', messages[action])}: ${file}`
    );
}

function run(argv = process.argv.slice(2)) {
    return main(argv).catch((error) => {
        const usage =
            error instanceof UsageError ||
            String(error && error.code).startsWith('ERR_PARSE_ARGS');
        const message = error && error.message ? error.message : 'Unknown';
        console.error(color('red', `Error: ${message}`));
        process.exitCode = usage ? ERROR_CODE_USAGE : ERROR_CODE_UNKNOWN;
    });
}

module.exports = { run, main, existingConfigAction };

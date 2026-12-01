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
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' }
};

const HELP = `Usage: solidarity-builder [options]

Build a .solidarity.json file. Without --modules it starts an interactive wizard.

Options:
  -m, --modules <list>  Comma-separated modules, e.g. "Node.js,Git" (no wizard)
  -o, --out <dir>       Directory for .solidarity.json (default: current directory)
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
    const unknown = selected.filter((name) => !modules.includes(name));

    if (unknown.length > 0) {
        throw new UsageError(
            `Unknown module: ${unknown.join(', ')}. ` +
                `Available: ${modules.join(', ')}`
        );
    }
    return selected;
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

async function writeConfig(outDirectory, selectedModules) {
    const directory = path.resolve(resolve(outDirectory.trim() || '.'));

    if (await createDirectory(directory)) {
        console.log(
            `${color('yellow', '✔')} ${color('bold', 'Create directory')}: ${directory}`
        );
    }

    const requirements = {};
    selectedModules.forEach((name) => {
        requirements[name] = loadJSON(path.join(MODULES_PATH, `${name}.json`));
    });

    const config = Object.assign(loadJSON(SOURCE_FILE_PATH), { requirements });
    const file = path.join(directory, OUTPUT_FILENAME);
    await saveJSON(file, config);
    return file;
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

    const answers =
        values.modules === undefined
            ? await askQuestions(modules)
            : {
                  out: values.out || '.',
                  modules: parseModuleList(values.modules, modules)
              };

    if (answers.modules.length === 0) {
        throw new UsageError('Please select at least one module');
    }

    const file = await writeConfig(answers.out, answers.modules);
    console.log(
        `${color('yellow', '✔')} ${color('bold', 'Create config file at')}: ${file}`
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

module.exports = { run, main };

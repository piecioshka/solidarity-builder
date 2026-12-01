const fs = require('fs');
const path = require('path');

const MODULES_PATH = path.join(__dirname, '..', 'modules');

function loadModule(name) {
    return JSON.parse(fs.readFileSync(path.join(MODULES_PATH, `${name}.json`), 'utf8'));
}

function cliRule(name) {
    return loadModule(name).find((rule) => rule.rule === 'cli');
}

describe('modules', () => {
    it('require the oldest supported Node.js LTS', () => {
        expect(cliRule('Node.js').semver).toBe('>=22.0.0');
    });

    it('require the npm major bundled with that Node.js LTS', () => {
        expect(cliRule('npm').semver).toBe('>=10.0.0');
    });

    it('require supported versions of Git, Docker and MongoDB', () => {
        expect(cliRule('Git').semver).toBe('>=2.39.0');
        expect(cliRule('Docker').semver).toBe('>=25.0.0');
        expect(cliRule('MongoDB').semver).toBe('>=7.0.0');
    });

    // In Solidarity "version" is the flag that prints the version
    // (e.g. "-V"), and "semver" is the required range.
    it('keep version ranges in "semver", not in "version"', () => {
        fs.readdirSync(MODULES_PATH)
            .filter((file) => file.endsWith('.json'))
            .forEach((file) => {
                JSON.parse(fs.readFileSync(path.join(MODULES_PATH, file), 'utf8'))
                    .filter((rule) => rule.rule === 'cli' && 'version' in rule)
                    .forEach((rule) => {
                        expect(rule.version)
                            .withContext(file)
                            .toMatch(/^-/);
                    });
            });
    });
});

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'cli.js');
const TMP = path.join(ROOT, 'tmp');
const pkg = require('../package.json');

// Runs the CLI without a TTY (stdin is a closed pipe), like in CI or a script.
function run(args, cwd = ROOT) {
    return spawnSync(process.execPath, [CLI, ...args], {
        cwd,
        encoding: 'utf8',
        input: '',
        timeout: 10000,
        env: { ...process.env, NO_COLOR: '1' }
    });
}

describe('cli', () => {
    let outDir;

    beforeEach(() => {
        fs.mkdirSync(TMP, { recursive: true });
        outDir = fs.mkdtempSync(path.join(TMP, 'cli-'));
    });

    afterEach(() => {
        fs.rmSync(outDir, { recursive: true, force: true });
    });

    it('prints help with --help', () => {
        const result = run(['--help']);

        expect(result.status).toBe(0);
        expect(result.stdout).toContain('Usage: solidarity-builder');
        expect(result.stdout).toContain('--modules');
    });

    it('prints the version with --version', () => {
        const result = run(['--version']);

        expect(result.status).toBe(0);
        expect(result.stdout.trim()).toBe(pkg.version);
    });

    it('writes .solidarity.json with the chosen modules', () => {
        const target = path.join(outDir, 'nested', 'dir');
        const result = run(['--modules', 'Node.js, Git', '--out', target]);

        expect(result.status).toBe(0);
        const config = JSON.parse(
            fs.readFileSync(path.join(target, '.solidarity.json'), 'utf8')
        );
        expect(Object.keys(config.requirements)).toEqual(['Node.js', 'Git']);
        expect(config.requirements['Node.js'][0].binary).toBe('node');
        expect(config.config.output).toBe('verbose');
    });

    it('writes to the current directory by default', () => {
        const result = run(['--modules', 'npm'], outDir);

        expect(result.status).toBe(0);
        expect(fs.existsSync(path.join(outDir, '.solidarity.json'))).toBe(true);
    });

    it('rejects an unknown module and lists the available ones', () => {
        const result = run(['--modules', 'Nope', '--out', outDir]);

        expect(result.status).toBe(2);
        expect(result.stderr).toContain('Unknown module: Nope');
        expect(result.stderr).toContain('Node.js');
        expect(fs.existsSync(path.join(outDir, '.solidarity.json'))).toBe(false);
    });

    it('fails instead of waiting for answers when there is no TTY', () => {
        const result = run([], outDir);

        expect(result.error).toBeUndefined();
        expect(result.status).toBe(2);
        expect(result.stderr).toContain('--modules');
    });

    describe('when .solidarity.json already exists', () => {
        const CUSTOM = '{"custom":true}\n';
        let file;

        beforeEach(() => {
            file = path.join(outDir, '.solidarity.json');
            fs.writeFileSync(file, CUSTOM);
        });

        it('keeps the file untouched and exits with 2 without --force', () => {
            const result = run(['--modules', 'npm', '--out', outDir]);

            expect(result.status).toBe(2);
            expect(result.stderr).toContain('already exists');
            expect(result.stderr).toContain('--force');
            expect(fs.readFileSync(file, 'utf8')).toBe(CUSTOM);
        });

        it('overwrites the file with --force', () => {
            const result = run(['--modules', 'npm', '--out', outDir, '--force']);

            expect(result.status).toBe(0);
            const config = JSON.parse(fs.readFileSync(file, 'utf8'));
            expect(config.custom).toBeUndefined();
            expect(Object.keys(config.requirements)).toEqual(['npm']);
        });

        it('overwrites the file with -f', () => {
            const result = run(['-m', 'npm', '-o', outDir, '-f']);

            expect(result.status).toBe(0);
            expect(JSON.parse(fs.readFileSync(file, 'utf8')).custom).toBeUndefined();
        });

        it('adds modules to the file with --merge and keeps own rules', () => {
            fs.writeFileSync(
                file,
                JSON.stringify({
                    custom: true,
                    requirements: { npm: [{ rule: 'cli', binary: 'npm' }] }
                })
            );
            const result = run(['--modules', 'npm,Git', '--out', outDir, '--merge']);

            expect(result.status).toBe(0);
            const config = JSON.parse(fs.readFileSync(file, 'utf8'));
            expect(config.custom).toBe(true);
            expect(Object.keys(config.requirements)).toEqual(['npm', 'Git']);
            expect(config.requirements.npm).toEqual([{ rule: 'cli', binary: 'npm' }]);
            expect(config.requirements.Git[0].binary).toBe('git');
        });

        it('adds modules with --merge to a file without requirements', () => {
            const result = run(['-m', 'Git', '-o', outDir, '--merge']);

            expect(result.status).toBe(0);
            const config = JSON.parse(fs.readFileSync(file, 'utf8'));
            expect(config.custom).toBe(true);
            expect(Object.keys(config.requirements)).toEqual(['Git']);
        });

        describe('with --merge and a file of the wrong shape', () => {
            const cases = [
                ['an array', '[1,2]', /must be a JSON object/],
                ['null', 'null', /must be a JSON object/],
                ['a number', '5', /must be a JSON object/],
                ['a string', '"text"', /must be a JSON object/],
                ['string requirements', '{"requirements":"x"}', /"requirements" must be an object/],
                ['null requirements', '{"requirements":null}', /"requirements" must be an object/],
                ['array requirements', '{"requirements":[]}', /"requirements" must be an object/],
                ['a string rule list', '{"requirements":{"Git":"x"}}', /"requirements\.Git" must be an array/],
                ['an object rule list', '{"requirements":{"Git":{}}}', /"requirements\.Git" must be an array/],
                ['a null rule list', '{"requirements":{"npm":null}}', /"requirements\.npm" must be an array/]
            ];

            cases.forEach(([name, content, message]) => {
                it(`keeps ${name} untouched and exits with 2`, () => {
                    fs.writeFileSync(file, content);
                    const result = run(['-m', 'Git', '-o', outDir, '--merge']);

                    expect(result.status).toBe(2);
                    expect(result.stdout).not.toContain('Add modules');
                    expect(result.stderr.trim().split('\n').length).toBe(1);
                    expect(result.stderr).toMatch(message);
                    expect(fs.readFileSync(file, 'utf8')).toBe(content);
                });
            });
        });

        it('does not rewrite the file with --merge when there is nothing to add', () => {
            const content = '{"custom":true,"requirements":{"Git":[],"npm":[]}}';
            fs.writeFileSync(file, content);
            const past = new Date('2020-01-01T00:00:00Z');
            fs.utimesSync(file, past, past);
            const result = run(['-m', 'Git,npm', '-o', outDir, '--merge']);

            expect(result.status).toBe(0);
            expect(result.stdout).not.toContain('Add modules');
            expect(result.stdout).toContain('Nothing to add');
            expect(result.stdout).toContain('Git, npm');
            expect(fs.readFileSync(file, 'utf8')).toBe(content);
            expect(fs.statSync(file).mtimeMs).toBe(past.getTime());
        });

        it('exits with 1 and a one-line message when --merge cannot read the file', () => {
            fs.chmodSync(file, 0o200);
            const result = run(['-m', 'Git', '-o', outDir, '--merge']);
            fs.chmodSync(file, 0o644);

            expect(result.status).toBe(1);
            expect(result.stderr.trim()).toBe(
                `Error: Cannot read ${file}: permission denied`
            );
            expect(fs.readFileSync(file, 'utf8')).toBe(CUSTOM);
        });

        it('keeps invalid JSON untouched and exits with 2 with --merge', () => {
            fs.writeFileSync(file, '{oops');
            const result = run(['-m', 'Git', '-o', outDir, '--merge']);

            expect(result.status).toBe(2);
            expect(fs.readFileSync(file, 'utf8')).toBe('{oops');
        });

        it('rejects --force together with --merge', () => {
            const result = run(['-m', 'npm', '-o', outDir, '--force', '--merge']);

            expect(result.status).toBe(2);
            expect(fs.readFileSync(file, 'utf8')).toBe(CUSTOM);
        });

        it('does not touch the file when the wizard has no terminal', () => {
            const result = run(['--out', outDir], outDir);

            expect(result.status).toBe(2);
            expect(fs.readFileSync(file, 'utf8')).toBe(CUSTOM);
        });
    });

    describe('when --out cannot be used', () => {
        it('exits with 2 when --out is a file', () => {
            const target = path.join(outDir, 'a-file');
            fs.writeFileSync(target, 'keep');
            const result = run(['-m', 'Git', '-o', target]);

            expect(result.status).toBe(2);
            expect(result.stderr.trim().split('\n').length).toBe(1);
            expect(result.stderr).toContain(
                `--out must be a directory: ${target} is a file`
            );
            expect(result.stderr).not.toContain('EEXIST');
            expect(fs.readFileSync(target, 'utf8')).toBe('keep');
        });

        it('exits with 2 when a parent of --out is a file', () => {
            const parent = path.join(outDir, 'a-file');
            fs.writeFileSync(parent, 'keep');
            const result = run(['-m', 'Git', '-o', path.join(parent, 'sub')]);

            expect(result.status).toBe(2);
            expect(result.stderr.trim().split('\n').length).toBe(1);
            expect(result.stderr).toContain(`${parent} is a file`);
            expect(result.stderr).not.toContain('ENOTDIR');
        });

        describe('in a read-only directory', () => {
            let readOnly;

            beforeEach(() => {
                readOnly = path.join(outDir, 'read-only');
                fs.mkdirSync(readOnly);
                fs.chmodSync(readOnly, 0o555);
            });

            afterEach(() => fs.chmodSync(readOnly, 0o755));

            it('exits with 1 and a one-line message when the file cannot be written', () => {
                const result = run(['-m', 'Git', '-o', readOnly]);

                expect(result.status).toBe(1);
                expect(result.stderr.trim().split('\n').length).toBe(1);
                expect(result.stderr).toContain(
                    `Cannot write ${path.join(readOnly, '.solidarity.json')}: permission denied`
                );
                expect(result.stderr).not.toContain('    at ');
            });

            it('exits with 1 and a one-line message when the directory cannot be created', () => {
                const target = path.join(readOnly, 'sub');
                const result = run(['-m', 'Git', '-o', target]);

                expect(result.status).toBe(1);
                expect(result.stderr.trim().split('\n').length).toBe(1);
                expect(result.stderr).toContain(
                    `Cannot create directory ${target}: permission denied`
                );
            });
        });
    });

    describe('when .solidarity.json is a directory', () => {
        let file;

        beforeEach(() => {
            file = path.join(outDir, '.solidarity.json');
            fs.mkdirSync(file);
        });

        [
            ['without flags', []],
            ['with --force', ['--force']],
            ['with --merge', ['--merge']]
        ].forEach(([name, flags]) => {
            it(`exits with 1 and the same one-line message ${name}`, () => {
                const result = run(['-m', 'Git', '-o', outDir, ...flags]);

                expect(result.status).toBe(1);
                expect(result.stderr.trim().split('\n').length).toBe(1);
                expect(result.stderr.trim()).toBe(
                    `Error: Cannot write ${file}: it is a directory`
                );
                expect(result.stderr).not.toContain('EISDIR');
                expect(fs.statSync(file).isDirectory()).toBe(true);
            });
        });
    });

    describe('module names', () => {
        it('match regardless of case and are saved under the canonical name', () => {
            const result = run(['-m', 'node.js, NPM,git', '-o', outDir]);

            expect(result.status).toBe(0);
            const config = JSON.parse(
                fs.readFileSync(path.join(outDir, '.solidarity.json'), 'utf8')
            );
            expect(Object.keys(config.requirements)).toEqual(['Node.js', 'npm', 'Git']);
        });

        it('match regardless of case with --merge', () => {
            const file = path.join(outDir, '.solidarity.json');
            fs.writeFileSync(file, '{"requirements":{"Git":[]}}');
            const result = run(['-m', 'GIT,docker', '-o', outDir, '--merge']);

            expect(result.status).toBe(0);
            const config = JSON.parse(fs.readFileSync(file, 'utf8'));
            expect(Object.keys(config.requirements)).toEqual(['Git', 'Docker']);
            expect(config.requirements.Git).toEqual([]);
        });

        it('are not repeated when given twice in a different case', () => {
            const result = run(['-m', 'Git,git', '-o', outDir]);

            expect(result.status).toBe(0);
            const config = JSON.parse(
                fs.readFileSync(path.join(outDir, '.solidarity.json'), 'utf8')
            );
            expect(Object.keys(config.requirements)).toEqual(['Git']);
        });
    });

    it('rejects unknown options', () => {
        const result = run(['--nope']);

        expect(result.status).toBe(2);
        expect(result.stderr).toContain('--nope');
    });
});

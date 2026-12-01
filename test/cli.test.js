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

    it('rejects unknown options', () => {
        const result = run(['--nope']);

        expect(result.status).toBe(2);
        expect(result.stderr).toContain('--nope');
    });
});

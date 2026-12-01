const fs = require('fs');
const path = require('path');

const { existingConfigAction } = require('../src/cli');

const TMP = path.join(__dirname, '..', 'tmp');

describe('existingConfigAction', () => {
    let dir;
    let file;

    beforeEach(() => {
        fs.mkdirSync(TMP, { recursive: true });
        dir = fs.mkdtempSync(path.join(TMP, 'existing-'));
        file = path.join(dir, '.solidarity.json');
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('writes without asking when the file does not exist', async () => {
        const confirm = jasmine.createSpy('confirm');

        await expectAsync(
            existingConfigAction(file, { interactive: true }, confirm)
        ).toBeResolvedTo('write');
        expect(confirm).not.toHaveBeenCalled();
    });

    describe('when the file exists', () => {
        beforeEach(() => fs.writeFileSync(file, '{}'));

        it('asks in the wizard and skips writing on "no"', async () => {
            const confirm = jasmine.createSpy('confirm').and.resolveTo(false);

            await expectAsync(
                existingConfigAction(file, { interactive: true }, confirm)
            ).toBeResolvedTo('skip');
            expect(confirm).toHaveBeenCalledWith(file);
        });

        it('asks in the wizard and writes on "yes"', async () => {
            const confirm = jasmine.createSpy('confirm').and.resolveTo(true);

            await expectAsync(
                existingConfigAction(file, { interactive: true }, confirm)
            ).toBeResolvedTo('write');
        });

        it('does not ask with --force or --merge', async () => {
            const confirm = jasmine.createSpy('confirm');

            await expectAsync(
                existingConfigAction(file, { force: true, interactive: true }, confirm)
            ).toBeResolvedTo('write');
            await expectAsync(
                existingConfigAction(file, { merge: true, interactive: true }, confirm)
            ).toBeResolvedTo('merge');
            expect(confirm).not.toHaveBeenCalled();
        });

        it('fails without a wizard and without --force', async () => {
            await expectAsync(
                existingConfigAction(file, { interactive: false })
            ).toBeRejectedWithError(/--force/);
        });
    });
});

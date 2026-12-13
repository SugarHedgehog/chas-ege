import { execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';

const scriptDir = fileURLToPath(new URL('.', import.meta.url));
const generatorPage = resolve(scriptDir, '../../dist/sh/pechmat.html');
const outputDir = resolve(scriptDir, '../../../chas-ege-latex/ege/variants-2026-2027');
const generatorUrl = pathToFileURL(generatorPage);
generatorUrl.hash = JSON.stringify({
    nabor: { zagol: '../zdn/matege2026p/matege2026p.js' },
    style: { menuLinkTarget: '_self', fon: 'white', pan: '#e9b96e' },
});
const usage = 'Использование: node dev/nabor-override/export-variants.mjs [начальный номер, количество, подвариантов]\nПо умолчанию: 14 7 5.';

async function exists(path) {
    try {
        await access(path);
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

async function main(args) {
    if (args.length === 1 && args[0] === '--help') {
        console.log(usage);
        return;
    }

    const [start, count, subvariants = 5] = args.length ? args.map(Number) : [14, 7, 5];
    const end = start + count - 1;
    if (args.length === 1 || args.length > 3 || args.some(arg => !/^\d+$/.test(arg)) ||
        ![start, count, subvariants, end].every(Number.isSafeInteger) ||
        count < 1 || subvariants < 1) {
        throw new Error(usage);
    }

    await access(generatorPage).catch(() => {
        throw new Error(`Не найдена страница ${generatorPage}. Соберите проект командой grunt.`);
    });
    const naborDir = join(scriptDir, 'nabor');
    const common = join(naborDir, 'nabor-override-all.js');
    await access(common);
    execFileSync('unzip', ['-v'], { stdio: 'ignore' });

    await mkdir(outputDir, { recursive: true });
    for (let number = start; number <= end; number++) {
        const destination = join(outputDir, `var_${number}`);
        if (await exists(destination)) throw new Error(`Папка варианта уже существует: ${destination}`);
    }

    execFileSync('bash', ['./batch-generate.sh', String(start), String(count), String(subvariants)], {
        cwd: scriptDir,
        stdio: 'inherit',
    });

    const temporary = await mkdtemp(join(outputDir, '.export-'));
    let browser;
    try {
        browser = await puppeteer.launch({
            executablePath: process.env.CHROMIUM_PATH,
            args: ['--allow-file-access-from-files'],
            downloadBehavior: { policy: 'allow', downloadPath: temporary },
        });
        const page = await browser.newPage();
        let batchError;
        page.on('dialog', async dialog => {
            if (!dialog.message().includes('Пакетная генерация полностью завершена')) {
                batchError = dialog.message();
            }
            await dialog.accept();
        });
        await page.evaluateOnNewDocument(() => {
            document.addEventListener('click', event => {
                const link = event.target;
                if (link.id !== 'latex-archive-placeholder') return;
                const index = sessionStorage.getItem('batchGen_index');
                const name = sessionStorage.getItem('batchGen_varname_' + index);
                const match = /^nabor-override-(\d+)\.js$/.exec(name);
                if (match) link.download = match[1] + '.zip';
            }, true);
        });
        await page.goto(generatorUrl.href);
        const files = [common];
        for (let number = start; number <= end; number++) {
            files.push(join(naborDir, `nabor-override-${number}.js`));
        }
        const [chooser] = await Promise.all([
            page.waitForFileChooser(),
            page.click('#batch-start-btn'),
        ]);
        await chooser.accept(files);

        for (let number = start; number <= end; number++) {
            console.log(`Ожидание архива варианта ${number}...`);
            const zipPath = join(temporary, `${number}.zip`);
            const deadline = Date.now() + 300_000;
            while (!await exists(zipPath)) {
                if (batchError) throw new Error(`Вариант ${number}: ${batchError}`);
                if (!browser.connected || page.isClosed() || Date.now() >= deadline) {
                    throw new Error(`Архив варианта ${number} не скачался.`);
                }
                await delay(250);
            }

            const extracted = join(temporary, String(number));
            execFileSync('unzip', ['-q', zipPath, '-d', extracted]);
            const tasks = await readFile(join(extracted, 'tasks.tex'), 'utf8');
            if (!tasks.includes(`\\varianttitle ${number}.`)) {
                throw new Error(`В архиве отсутствуют задания варианта ${number}.`);
            }
            await access(join(extracted, 'answers.tex'));
            await rename(extracted, join(outputDir, `var_${number}`));
        }
        console.log(`Варианты распакованы в ${outputDir}`);
    } finally {
        try {
            await browser?.close();
        } finally {
            await rm(temporary, { recursive: true, force: true });
        }
    }
}

main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

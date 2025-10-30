const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 10001;
const PROJECT_ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const GENERATED_DIR = path.join(PROJECT_ROOT, 'generated');
const DB_PATH = path.join(DATA_DIR, 'generations.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(GENERATED_DIR, { recursive: true });

const db = new Database(DB_PATH);

db.exec(`
    CREATE TABLE IF NOT EXISTS generations (
        id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        output_options_json TEXT NOT NULL,
        input_image_path TEXT NOT NULL,
        output_paths_json TEXT NOT NULL,
        palette_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
`);

ensureColumnExists('generations', 'palette_json', "TEXT NOT NULL DEFAULT '[]'");

app.use(express.json({ limit: '50mb' }));

app.use('/generated', express.static(GENERATED_DIR));
app.use('/dist', express.static(path.join(PROJECT_ROOT, 'dist')));
app.use('/styles', express.static(path.join(PROJECT_ROOT, 'styles')));
app.use('/cli-dist', express.static(path.join(PROJECT_ROOT, 'cli-dist')));
app.use('/scripts', express.static(path.join(PROJECT_ROOT, 'scripts')));

app.post('/api/generations', (req, res) => {
    try {
        const { settings, outputOptions, svg, inputImageDataUrl, palette } = req.body || {};

        if (!settings || typeof settings !== 'object') {
            return res.status(400).json({ message: 'Missing settings payload' });
        }
        if (!Array.isArray(palette)) {
            return res.status(400).json({ message: 'Missing palette payload' });
        }
        if (!outputOptions || typeof outputOptions !== 'object') {
            return res.status(400).json({ message: 'Missing output options payload' });
        }
        if (typeof svg !== 'string' || svg.trim().length === 0) {
            return res.status(400).json({ message: 'Missing SVG payload' });
        }
        if (typeof inputImageDataUrl !== 'string' || inputImageDataUrl.trim().length === 0) {
            return res.status(400).json({ message: 'Missing input image data URL' });
        }

        const generationId = typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

        const generationDir = path.join(GENERATED_DIR, generationId);
        fs.mkdirSync(generationDir, { recursive: true });

        const inputImagePath = path.join(generationDir, 'input-image');
        const { relativePath: savedInputImagePath } = writeDataUrlToFile(inputImageDataUrl, inputImagePath);

        const svgPath = path.join(generationDir, 'output.svg');
        fs.writeFileSync(svgPath, svg, 'utf8');
        const relativeSvgPath = toRelativeStaticPath(svgPath);

        const palettePath = path.join(generationDir, 'palette.json');
        fs.writeFileSync(palettePath, JSON.stringify(palette, null, 2), 'utf8');
        const relativePalettePath = toRelativeStaticPath(palettePath);

        const outputPaths = [relativeSvgPath];
        const createdAt = Date.now();

        const insert = db.prepare(`
            INSERT INTO generations (id, settings_json, output_options_json, input_image_path, output_paths_json, palette_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        insert.run(
            generationId,
            JSON.stringify(settings),
            JSON.stringify(outputOptions),
            savedInputImagePath,
            JSON.stringify(outputPaths),
            JSON.stringify(palette),
            createdAt
        );

        res.status(201).json({
            id: generationId,
            settings,
            outputOptions,
            inputImagePath: savedInputImagePath,
            outputs: outputPaths,
            palette,
            palettePath: relativePalettePath,
            createdAt,
        });
    } catch (err) {
        console.error('Failed to persist generation', err);
        res.status(500).json({ message: 'Failed to persist generation' });
    }
});

app.get('/api/generations/:id', (req, res) => {
    try {
        const { id } = req.params;
        const row = db.prepare(`SELECT * FROM generations WHERE id = ?`).get(id);
        if (!row) {
            return res.status(404).json({ message: 'Generation not found' });
        }
        const palette = resolvePalette(row);

        res.json({
            id: row.id,
            settings: JSON.parse(row.settings_json),
            outputOptions: JSON.parse(row.output_options_json),
            inputImagePath: row.input_image_path,
            outputs: JSON.parse(row.output_paths_json),
            palette,
            createdAt: row.created_at,
            palettePath: getPalettePath(row.id),
        });
    } catch (err) {
        console.error('Failed to load generation', err);
        res.status(500).json({ message: 'Failed to load generation' });
    }
});

app.get('/', (_req, res) => {
    res.sendFile(path.join(PROJECT_ROOT, 'index.html'));
});

app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
        return next();
    }
    res.sendFile(path.join(PROJECT_ROOT, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Paint by numbers server listening on http://localhost:${PORT}`);
});

function writeDataUrlToFile(dataUrl, outputPathWithoutExtension) {
    const match = /^data:(.+);base64,(.*)$/u.exec(dataUrl);
    if (!match) {
        throw new Error('Invalid data URL');
    }
    const mime = match[1];
    const data = match[2];
    const extension = mimeToExtension(mime);
    const outputPath = `${outputPathWithoutExtension}.${extension}`;
    const buffer = Buffer.from(data, 'base64');
    fs.writeFileSync(outputPath, buffer);
    return { relativePath: toRelativeStaticPath(outputPath), absolutePath: outputPath };
}

function mimeToExtension(mime) {
    switch (mime) {
        case 'image/png':
            return 'png';
        case 'image/jpeg':
            return 'jpg';
        default:
            throw new Error(`Unsupported mime type: ${mime}`);
    }
}

function toRelativeStaticPath(absolutePath) {
    const relative = path.relative(PROJECT_ROOT, absolutePath).split(path.sep).join(path.posix.sep);
    return `/${relative}`;
}

function ensureColumnExists(tableName, columnName, definition) {
    const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
    const exists = columns.some((col) => col.name === columnName);
    if (!exists) {
        db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`).run();
    }
}

function resolvePalette(row) {
    let palette = [];
    try {
        palette = JSON.parse(row.palette_json ?? '[]');
    } catch (err) {
        palette = [];
    }

    if (!Array.isArray(palette) || palette.length === 0) {
        const diskPalette = readPaletteFromDisk(row.id);
        if (diskPalette.length > 0) {
            palette = diskPalette;
            db.prepare('UPDATE generations SET palette_json = ? WHERE id = ?').run(JSON.stringify(palette), row.id);
        }
    }

    return palette;
}

function readPaletteFromDisk(generationId) {
    try {
        const palettePath = getPaletteAbsolutePath(generationId);
        if (fs.existsSync(palettePath)) {
            const contents = fs.readFileSync(palettePath, 'utf8');
            const data = JSON.parse(contents);
            return Array.isArray(data) ? data : [];
        }
    } catch (err) {
        console.warn(`Unable to read palette for generation ${generationId}`, err);
    }
    return [];
}

function getPalettePath(generationId) {
    const absPath = getPaletteAbsolutePath(generationId);
    if (fs.existsSync(absPath)) {
        return toRelativeStaticPath(absPath);
    }
    return null;
}

function getPaletteAbsolutePath(generationId) {
    return path.join(GENERATED_DIR, generationId, 'palette.json');
}

/**
 * Module that provides function the GUI uses and updates the DOM accordingly
 */

import { CancellationToken, delay, IMap, RGB } from "./common";
import { GUIProcessManager, ProcessResult } from "./guiprocessmanager";
import { ClusteringColorSpace, Settings } from "./settings";
import { saveGeneration, OutputOptions, GenerationRecord } from "./api";

declare function saveSvgAsPng(el: Node, filename: string): void;

let processResult: ProcessResult | null = null;
let cancellationToken: CancellationToken = new CancellationToken();
let currentGenerationId: string | null = null;

const timers: IMap<Date> = {};
export function time(name: string) {
    console.time(name);
    timers[name] = new Date();
}

export function timeEnd(name: string) {
    console.timeEnd(name);
    const ms = new Date().getTime() - timers[name].getTime();
    log(name + ": " + ms + "ms");
    delete timers[name];
}

export function log(str: string) {
    $("#log").append("<br/><span>" + str + "</span>");
}

export function setCurrentGenerationId(id: string | null) {
    currentGenerationId = id;
    updateBrowserUrl(id);
}

export function getCurrentGenerationId(): string | null {
    return currentGenerationId;
}

function updateBrowserUrl(id: string | null) {
    const url = new URL(window.location.href);
    if (id && id.length > 0) {
        url.searchParams.set("id", id);
    } else {
        url.searchParams.delete("id");
    }
    window.history.replaceState({}, "", url.toString());
}

export function parseSettings(): Settings {
    const settings = new Settings();

    if ($("#optColorSpaceRGB").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.RGB;
    } else if ($("#optColorSpaceHSL").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.HSL;
    } else if ($("#optColorSpaceRGB").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.LAB;
    }

    if ($("#optFacetRemovalLargestToSmallest").prop("checked")) {
        settings.removeFacetsFromLargeToSmall = true;
    } else {
        settings.removeFacetsFromLargeToSmall = false;
    }

    settings.randomSeed = parseInt($("#txtRandomSeed").val() + "");
    settings.kMeansNrOfClusters = parseInt($("#txtNrOfClusters").val() + "");
    settings.kMeansMinDeltaDifference = parseFloat($("#txtClusterPrecision").val() + "");

    settings.removeFacetsSmallerThanNrOfPoints = parseInt($("#txtRemoveFacetsSmallerThan").val() + "");
    settings.maximumNumberOfFacets = parseInt($("#txtMaximumNumberOfFacets").val() + "");

    settings.nrOfTimesToHalveBorderSegments = parseInt($("#txtNrOfTimesToHalveBorderSegments").val() + "");

    settings.narrowPixelStripCleanupRuns = parseInt($("#txtNarrowPixelStripCleanupRuns").val() + "");

    settings.resizeImageIfTooLarge = $("#chkResizeImage").prop("checked");
    settings.resizeImageWidth = parseInt($("#txtResizeWidth").val() + "");
    settings.resizeImageHeight = parseInt($("#txtResizeHeight").val() + "");

    const restrictedColorLines = ($("#txtKMeansColorRestrictions").val() + "").split("\n");
    for (const line of restrictedColorLines) {
        const tline = line.trim();
        if (tline.indexOf("//") === 0) {
            // comment, skip
        } else {
            const rgbparts = tline.split(",");
            if (rgbparts.length === 3) {
                let red = parseInt(rgbparts[0]);
                let green = parseInt(rgbparts[1]);
                let blue = parseInt(rgbparts[2]);
                if (red < 0) red = 0;
                if (red > 255) red = 255;
                if (green < 0) green = 0;
                if (green > 255) green = 255;
                if (blue < 0) blue = 0;
                if (blue > 255) blue = 255;

                if (!isNaN(red) && !isNaN(green) && !isNaN(blue)) {
                    settings.kMeansColorRestrictions.push([red, green, blue]);
                }
            }
        }
    }

    return settings;
}

export function applySettingsToUI(saved: Partial<Settings>) {
    if (typeof saved.kMeansClusteringColorSpace === "number") {
        $("#optColorSpaceRGB").prop("checked", saved.kMeansClusteringColorSpace === ClusteringColorSpace.RGB);
        $("#optColorSpaceHSL").prop("checked", saved.kMeansClusteringColorSpace === ClusteringColorSpace.HSL);
        $("#optColorSpaceLAB").prop("checked", saved.kMeansClusteringColorSpace === ClusteringColorSpace.LAB);
    }

    if (typeof saved.removeFacetsFromLargeToSmall === "boolean") {
        $("#optFacetRemovalLargestToSmallest").prop("checked", saved.removeFacetsFromLargeToSmall);
        $("#optFacetRemovalSmallestToLargest").prop("checked", !saved.removeFacetsFromLargeToSmall);
    }

    if (typeof saved.randomSeed === "number" && !isNaN(saved.randomSeed)) {
        $("#txtRandomSeed").val(saved.randomSeed.toString());
    }
    if (typeof saved.kMeansNrOfClusters === "number" && !isNaN(saved.kMeansNrOfClusters)) {
        $("#txtNrOfClusters").val(saved.kMeansNrOfClusters.toString());
    }
    if (typeof saved.kMeansMinDeltaDifference === "number" && !isNaN(saved.kMeansMinDeltaDifference)) {
        $("#txtClusterPrecision").val(saved.kMeansMinDeltaDifference.toString());
    }
    if (typeof saved.removeFacetsSmallerThanNrOfPoints === "number" && !isNaN(saved.removeFacetsSmallerThanNrOfPoints)) {
        $("#txtRemoveFacetsSmallerThan").val(saved.removeFacetsSmallerThanNrOfPoints.toString());
    }
    if (typeof saved.maximumNumberOfFacets === "number" && !isNaN(saved.maximumNumberOfFacets)) {
        $("#txtMaximumNumberOfFacets").val(saved.maximumNumberOfFacets.toString());
    }
    if (typeof saved.nrOfTimesToHalveBorderSegments === "number" && !isNaN(saved.nrOfTimesToHalveBorderSegments)) {
        $("#txtNrOfTimesToHalveBorderSegments").val(saved.nrOfTimesToHalveBorderSegments.toString());
    }
    if (typeof saved.narrowPixelStripCleanupRuns === "number" && !isNaN(saved.narrowPixelStripCleanupRuns)) {
        $("#txtNarrowPixelStripCleanupRuns").val(saved.narrowPixelStripCleanupRuns.toString());
    }
    if (typeof saved.resizeImageIfTooLarge === "boolean") {
        $("#chkResizeImage").prop("checked", saved.resizeImageIfTooLarge);
    }
    if (typeof saved.resizeImageWidth === "number" && !isNaN(saved.resizeImageWidth)) {
        $("#txtResizeWidth").val(saved.resizeImageWidth.toString());
    }
    if (typeof saved.resizeImageHeight === "number" && !isNaN(saved.resizeImageHeight)) {
        $("#txtResizeHeight").val(saved.resizeImageHeight.toString());
    }

    if (Array.isArray(saved.kMeansColorRestrictions)) {
        const lines: string[] = [];
        for (const restriction of saved.kMeansColorRestrictions) {
            if (Array.isArray(restriction)) {
                lines.push(restriction.join(","));
            } else if (typeof restriction === "string") {
                lines.push(restriction);
            }
        }
        if (lines.length > 0) {
            $("#txtKMeansColorRestrictions").val(lines.join("\n"));
        }
    }

    if (typeof M !== "undefined" && M.updateTextFields) {
        M.updateTextFields();
    }
}

export function applyOutputOptionsToUI(options: OutputOptions) {
    $("#chkShowLabels").prop("checked", !!options.showLabels);
    $("#chkFillFacets").prop("checked", !!options.fillFacets);
    $("#chkShowBorders").prop("checked", !!options.showBorders);

    if (typeof options.sizeMultiplier === "number" && !isNaN(options.sizeMultiplier)) {
        $("#txtSizeMultiplier").val(options.sizeMultiplier.toString());
    }
    if (typeof options.fontSize === "number" && !isNaN(options.fontSize)) {
        $("#txtLabelFontSize").val(options.fontSize.toString());
    }
    if (typeof options.fontColor === "string") {
        $("#txtLabelFontColor").val(options.fontColor);
    }
    if (typeof (options as any).borderColor === "string") {
        $("#txtBorderColor").val((options as any).borderColor);
    }

    const highlightEnabled = !!options.highlight?.enabled;
    $("#chkHighlightColor").prop("checked", highlightEnabled);
    if (highlightEnabled && typeof options.highlight?.colorIndex === "number" && !isNaN(options.highlight.colorIndex)) {
        $("#txtHighlightColorIndex").val(options.highlight.colorIndex.toString());
    } else {
        $("#txtHighlightColorIndex").val("");
    }

    if (typeof M !== "undefined" && M.updateTextFields) {
        M.updateTextFields();
    }
}

function collectOutputOptions(): OutputOptions {
    const showLabels = $("#chkShowLabels").prop("checked");
    const fillFacets = $("#chkFillFacets").prop("checked");
    const showBorders = $("#chkShowBorders").prop("checked");

    const parsedSizeMultiplier = parseInt($("#txtSizeMultiplier").val() + "", 10);
    const parsedFontSize = parseInt($("#txtLabelFontSize").val() + "", 10);
    const fontColor = $("#txtLabelFontColor").val() + "";
    const borderColor = $("#txtBorderColor").val() + "";

    const highlightEnabled = $("#chkHighlightColor").prop("checked");
    const parsedHighlightIndex = parseInt($("#txtHighlightColorIndex").val() + "", 10);

    return {
        showLabels,
        fillFacets,
        showBorders,
        sizeMultiplier: isNaN(parsedSizeMultiplier) ? 1 : parsedSizeMultiplier,
        fontSize: isNaN(parsedFontSize) ? 50 : parsedFontSize,
        fontColor,
        borderColor,
        highlight: {
            enabled: highlightEnabled,
            colorIndex: highlightEnabled && !isNaN(parsedHighlightIndex) ? parsedHighlightIndex : null,
        },
    };
}

async function persistGeneration(settings: Settings): Promise<GenerationRecord | null> {
    if (processResult == null) {
        return null;
    }

    const rawSvgElement = $("#svgContainer svg").get(0);
    const canvas = document.getElementById("canvas") as HTMLCanvasElement | null;
    if (!rawSvgElement || !canvas || canvas.width === 0 || canvas.height === 0) {
        return null;
    }

    if (!(rawSvgElement instanceof SVGSVGElement)) {
        log("Unable to persist output because SVG element is missing");
        return null;
    }

    const svgElement = rawSvgElement;

    const serializer = new XMLSerializer();
    const serializedSvg = serializer.serializeToString(svgElement);
    const svgContent = '<?xml version="1.0" standalone="no"?>\r\n' + serializedSvg;

    let inputImageDataUrl: string;
    try {
        inputImageDataUrl = canvas.toDataURL("image/png");
    } catch (err) {
        log("Unable to capture canvas for persistence");
        console.error(err);
        return null;
    }

    const payload = {
        settings: serializeSettings(settings),
        outputOptions: collectOutputOptions(),
        svg: svgContent,
        inputImageDataUrl,
        palette: serializePalette(processResult.colorsByIndex),
    };

    try {
        const record = await saveGeneration(payload);
        log("Saved generation with ID: " + record.id);
        return record;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log("Error persisting generation: " + message);
        console.error(err);
        return null;
    }
}

function serializeSettings(settings: Settings): Settings {
    return JSON.parse(JSON.stringify(settings)) as Settings;
}

function serializePalette(colors: RGB[]): RGB[] {
    return colors.map((color) => [color[0], color[1], color[2]] as RGB);
}

export async function loadImageFromUrl(src: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            const canvas = document.getElementById("canvas") as HTMLCanvasElement;
            const ctx = canvas.getContext("2d")!;
            const width = image.naturalWidth || image.width;
            const height = image.naturalHeight || image.height;
            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(image, 0, 0);
            resolve();
        };
        image.onerror = () => {
            reject(new Error("Unable to load saved image"));
        };
        image.crossOrigin = "anonymous";
        image.src = src;
    });
}

export async function restoreSavedGeneration(record: GenerationRecord): Promise<void> {
    cancellationToken.isCancelled = true;
    cancellationToken = new CancellationToken();
    processResult = null;

    const svgContainer = $("#svgContainer");
    const paletteContainer = $("#palette");

    let palette: RGB[] = Array.isArray(record.palette) ? record.palette as RGB[] : [];

    if ((!palette || palette.length === 0) && record.palettePath) {
        try {
            const response = await fetch(record.palettePath);
            if (response.ok) {
                const data = await response.json();
                if (Array.isArray(data)) {
                    palette = data as RGB[];
                }
            }
        } catch (err) {
            console.warn("Unable to fetch palette file", err);
        }
    }

    try {
        if (Array.isArray(record.outputs) && record.outputs.length > 0) {
            const response = await fetch(record.outputs[0]);
            if (!response.ok) {
                throw new Error(`Unable to load saved SVG (${response.status})`);
            }
            const svgText = await response.text();
            const parser = new DOMParser();
            const svgDocument = parser.parseFromString(svgText, "image/svg+xml");
            const parsedSvg = svgDocument.documentElement;
            if (parsedSvg && parsedSvg instanceof SVGSVGElement) {
                const importedSvg = document.importNode(parsedSvg, true);
                svgContainer.empty().append(importedSvg);
            } else {
                throw new Error("Invalid SVG payload");
            }
        } else {
            svgContainer.empty();
        }
    } catch (err) {
        svgContainer.empty();
        const message = err instanceof Error ? err.message : String(err);
        log("Unable to load saved SVG: " + message);
        console.error(err);
    }

    paletteContainer.empty();
    let normalizedPalette: RGB[] = [];

    if (Array.isArray(palette) && palette.length > 0) {
        normalizedPalette = palette
            .filter((entry): entry is RGB => Array.isArray(entry) && entry.length === 3)
            .map((entry) => [Number(entry[0]), Number(entry[1]), Number(entry[2])] as RGB);
    }

    if (normalizedPalette.length === 0) {
        const svgElement = svgContainer.find('svg').get(0) as SVGSVGElement | undefined;
        normalizedPalette = derivePaletteFromSvg(svgElement);
    }

    if (normalizedPalette.length > 0) {
        paletteContainer.append(createPaletteHtml(normalizedPalette, null));
        ($("#palette .color") as any).tooltip();
    } else {
        log("Palette data unavailable for this generation. Re-run the process to regenerate swatches.");
    }

    const tabsOutputEl = document.getElementById("tabsOutput");
    if (typeof M !== "undefined" && tabsOutputEl) {
        const tabsOutput = M.Tabs.getInstance(tabsOutputEl);
        if (tabsOutput) {
            tabsOutput.select("output-pane");
        }
    }

    $(".status").removeClass("active").removeClass("complete");
    $(".status.SVGGenerate").addClass("complete");
    $("#statusSVGGenerate").css("width", "100%");
}

function derivePaletteFromSvg(svgElement: SVGSVGElement | undefined): RGB[] {
    if (!svgElement) {
        return [];
    }

    const rgbRegex = /^rgb\((\d+),(\d+),(\d+)\)$/i;
    const paletteMap = new Map<string, RGB>();

    const paths = svgElement.querySelectorAll('path');
    paths.forEach((path) => {
        let color: string | null = path.getAttribute('fill');
        if ((!color || color === 'none') && path.style && path.style.fill) {
            color = path.style.fill;
        }
        if (!color || color === 'none') {
            const styleAttr = path.getAttribute('style');
            if (styleAttr) {
                const fillMatch = styleAttr.match(/fill\s*:\s*([^;]+)/i);
                if (fillMatch) {
                    color = fillMatch[1].trim();
                }
            }
        }

        if (!color || color === 'none') {
            return;
        }

        const match = color.match(rgbRegex);
        if (match) {
            const key = match[0];
            if (!paletteMap.has(key)) {
                paletteMap.set(key, [Number(match[1]), Number(match[2]), Number(match[3])] as RGB);
            }
        }
    });

    return Array.from(paletteMap.values());
}

export async function process(persist: boolean = true) {
    try {
        const settings: Settings = ensureRandomSeed(parseSettings());
        // cancel old process & create new
        cancellationToken.isCancelled = true;
        cancellationToken = new CancellationToken();
        processResult = await GUIProcessManager.process(settings, cancellationToken);
        await updateOutput();
        const tabsOutput = M.Tabs.getInstance(document.getElementById("tabsOutput")!);
        tabsOutput.select("output-pane");
        if (persist) {
            const record = await persistGeneration(settings);
            if (record !== null) {
                setCurrentGenerationId(record.id);
            }
        }
    } catch (e) {
        if (e instanceof Error) {
            log("Error: " + e.message + " at " + e.stack);
        } else {
            log("Error: " + String(e));
        }
    }
}

function ensureRandomSeed(settings: Settings): Settings {
    const needsSeed = !Number.isFinite(settings.randomSeed) || settings.randomSeed === 0;
    if (needsSeed) {
        settings.randomSeed = Math.floor(Date.now());
        $("#txtRandomSeed").val(settings.randomSeed.toString());
        if (typeof M !== "undefined" && M.updateTextFields) {
            M.updateTextFields();
        }
    }
    return settings;
}

export async function updateOutput() {

    if (processResult != null) {
        const showLabels = $("#chkShowLabels").prop("checked");
        const fill = $("#chkFillFacets").prop("checked");
        const stroke = $("#chkShowBorders").prop("checked");

        const sizeMultiplier = parseInt($("#txtSizeMultiplier").val() + "");
        const fontSize = parseInt($("#txtLabelFontSize").val() + "");

        const fontColor = $("#txtLabelFontColor").val() + "";
        const borderColor = $("#txtBorderColor").val() + "";

        let highlightColorIndex: number | null = null;
        const highlightEnabled = $("#chkHighlightColor").prop("checked");
        if (highlightEnabled) {
            const parsedHighlightIndex = parseInt($("#txtHighlightColorIndex").val() + "");
            if (!isNaN(parsedHighlightIndex) && parsedHighlightIndex >= 0 && parsedHighlightIndex < processResult.colorsByIndex.length) {
                highlightColorIndex = parsedHighlightIndex;
            } else if (!isNaN(parsedHighlightIndex)) {
                log("Highlight color index out of range, ignoring highlight request.");
            }
        }

        $("#statusSVGGenerate").css("width", "0%");

        $(".status.SVGGenerate").removeClass("complete");
        $(".status.SVGGenerate").addClass("active");

        const svg = await GUIProcessManager.createSVG(processResult.facetResult, processResult.colorsByIndex, sizeMultiplier, fill, stroke, showLabels, fontSize, fontColor, borderColor, (progress) => {
            if (cancellationToken.isCancelled) { throw new Error("Cancelled"); }
            $("#statusSVGGenerate").css("width", Math.round(progress * 100) + "%");
        }, highlightColorIndex);
        $("#svgContainer").empty().append(svg);
        $("#palette").empty().append(createPaletteHtml(processResult.colorsByIndex, highlightColorIndex));
        ($("#palette .color") as any).tooltip();
        $(".status").removeClass("active");
        $(".status.SVGGenerate").addClass("complete");
    }
}

function createPaletteHtml(colorsByIndex: RGB[], highlightColorIndex: number | null) {
    let html = "";
    for (let c: number = 0; c < colorsByIndex.length; c++) {
        const style = "background-color: " + `rgb(${colorsByIndex[c][0]},${colorsByIndex[c][1]},${colorsByIndex[c][2]})`;
        const highlightClass = highlightColorIndex === c ? " highlighted" : "";
        html += `<div class="color${highlightClass} tooltipped" data-color-index="${c}" style="${style}" data-tooltip="${colorsByIndex[c][0]},${colorsByIndex[c][1]},${colorsByIndex[c][2]}">${c}</div>`;
    }
    return $(html);
}

export function downloadPalettePng() {
    if (processResult == null) { return; }
    const colorsByIndex: RGB[] = processResult.colorsByIndex;

    const canvas = document.createElement("canvas");

    const nrOfItemsPerRow = 10;
    const nrRows = Math.ceil(colorsByIndex.length / nrOfItemsPerRow);
    const margin = 10;
    const cellWidth = 80;
    const cellHeight = 70;

    canvas.width = margin + nrOfItemsPerRow * (cellWidth + margin);
    canvas.height = margin + nrRows * (cellHeight + margin);
    const ctx = canvas.getContext("2d")!;
    ctx.translate(0.5, 0.5);

    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < colorsByIndex.length; i++) {
        const color = colorsByIndex[i];

        const x = margin + (i % nrOfItemsPerRow) * (cellWidth + margin);
        const y = margin + Math.floor(i / nrOfItemsPerRow) * (cellHeight + margin);

        ctx.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
        ctx.fillRect(x, y, cellWidth, cellHeight - 20);
        ctx.strokeStyle = "#888";
        ctx.strokeRect(x, y, cellWidth, cellHeight - 20);

        const nrText = i + "";
        ctx.fillStyle = "black";
        ctx.strokeStyle = "#CCC";
        ctx.font = "20px Tahoma";
        const nrTextSize = ctx.measureText(nrText);
        ctx.lineWidth = 2;
        ctx.strokeText(nrText, x + cellWidth / 2 - nrTextSize.width / 2, y + cellHeight / 2 - 5);
        ctx.fillText(nrText, x + cellWidth / 2 - nrTextSize.width / 2, y + cellHeight / 2 - 5);
        ctx.lineWidth = 1;

        ctx.font = "10px Tahoma";
        const rgbText = "RGB: " + Math.floor(color[0]) + "," + Math.floor(color[1]) + "," + Math.floor(color[2]);
        const rgbTextSize = ctx.measureText(rgbText);
        ctx.fillStyle = "black";
        ctx.fillText(rgbText, x + cellWidth / 2 - rgbTextSize.width / 2, y + cellHeight - 10);
    }

    const dataURL = canvas.toDataURL("image/png");
    const dl = document.createElement("a");
    document.body.appendChild(dl);
    dl.setAttribute("href", dataURL);
    dl.setAttribute("download", "palette.png");
    dl.click();
}

export function downloadPNG() {
    const svgNode = $("#svgContainer svg").get(0);
    if (svgNode) {
        saveSvgAsPng(svgNode, "paintbynumbers.png");
    }
}

export function downloadSVG() {
    if ($("#svgContainer svg").length > 0) {
        const svgEl = $("#svgContainer svg").get(0) as any;

        svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        const svgData = svgEl.outerHTML;
        const preface = '<?xml version="1.0" standalone="no"?>\r\n';
        const svgBlob = new Blob([preface, svgData], { type: "image/svg+xml;charset=utf-8" });
        const svgUrl = URL.createObjectURL(svgBlob);
        const downloadLink = document.createElement("a");
        downloadLink.href = svgUrl;
        downloadLink.download = "paintbynumbers.svg";
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);

        /*
        var svgAsXML = (new XMLSerializer).serializeToString(<any>$("#svgContainer svg").get(0));
        let dataURL = "data:image/svg+xml," + encodeURIComponent(svgAsXML);
        var dl = document.createElement("a");
        document.body.appendChild(dl);
        dl.setAttribute("href", dataURL);
        dl.setAttribute("download", "paintbynumbers.svg");
        dl.click();
        */
    }
}

export async function downloadHighlights() {
    if (processResult == null) { return; }

    const showLabels = $("#chkShowLabels").prop("checked");
    const fill = $("#chkFillFacets").prop("checked");
    const stroke = $("#chkShowBorders").prop("checked");

    const sizeMultiplier = parseInt($("#txtSizeMultiplier").val() + "");
    const fontSize = parseInt($("#txtLabelFontSize").val() + "");
    const fontColor = $("#txtLabelFontColor").val() + "";
    const borderColor = $("#txtBorderColor").val() + "";

    for (let idx = 0; idx < processResult.colorsByIndex.length; idx++) {
        const svg = await GUIProcessManager.createSVG(processResult.facetResult, processResult.colorsByIndex, sizeMultiplier, fill, stroke, showLabels, fontSize, fontColor, borderColor, null, idx);
        const serializedSvg = new XMLSerializer().serializeToString(svg);
        const preface = '<?xml version="1.0" standalone="no"?>\r\n';
        const svgBlob = new Blob([preface, serializedSvg], { type: "image/svg+xml;charset=utf-8" });
        const svgUrl = URL.createObjectURL(svgBlob);
        const downloadLink = document.createElement("a");
        downloadLink.href = svgUrl;
        downloadLink.download = `paintbynumbers-highlight-${idx}.svg`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URL.revokeObjectURL(svgUrl);
        await delay(0);
    }
}

export function loadExample(imgId: string) {
    // load image
    const img = document.getElementById(imgId) as HTMLImageElement;
    const c = document.getElementById("canvas") as HTMLCanvasElement;
    const ctx = c.getContext("2d")!;
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
}

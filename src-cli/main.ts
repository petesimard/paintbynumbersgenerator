import * as canvas from "canvas";
import * as fs from "fs";
import minimist from "minimist";
import * as path from "path";
import * as process from "process";
import { ColorReducer } from "../src/colorreductionmanagement";
import { RGB } from "../src/common";
import { FacetBorderSegmenter } from "../src/facetBorderSegmenter";
import { FacetBorderTracer } from "../src/facetBorderTracer";
import { FacetCreator } from "../src/facetCreator";
import { FacetLabelPlacer } from "../src/facetLabelPlacer";
import { FacetResult } from "../src/facetmanagement";
import { FacetReducer } from "../src/facetReducer";
import { Settings } from "../src/settings";
import { Point } from "../src/structs/point";
class CLISettingsOutputProfile {
    public name: string = "";
    public svgShowLabels: boolean = true;
    public svgFillFacets: boolean = true;
    public svgShowBorders: boolean = true;
    public svgSizeMultiplier: number = 3;

    public svgFontSize: number = 60;
    public svgFontColor: string = "black";

    public svgColorHighlight: boolean = false;

    public filetype: "svg" | "png" | "jpg" = "svg";
    public filetypeQuality: number = 95;
}

class CLISettings extends Settings {

    public outputProfiles: CLISettingsOutputProfile[] = [];

}

async function rasterizeSvg(svgString: string, format: "png" | "jpg", quality?: number) {
    const svgBuffer = Buffer.from(svgString);
    const svgImage = await canvas.loadImage(svgBuffer);
    const width = Math.ceil(svgImage.width);
    const height = Math.ceil(svgImage.height);
    const outputCanvas = canvas.createCanvas(width, height);
    const outputContext = outputCanvas.getContext("2d");

    if (format === "jpg") {
        outputContext.fillStyle = "#ffffff";
        outputContext.fillRect(0, 0, width, height);
    } else {
        outputContext.clearRect(0, 0, width, height);
    }

    outputContext.drawImage(svgImage, 0, 0, width, height);

    if (format === "jpg") {
        const normalizedQuality = typeof quality === "number" ? Math.max(0, Math.min(1, quality / 100)) : 0.95;
        return outputCanvas.toBuffer("image/jpeg", { quality: normalizedQuality });
    }

    return outputCanvas.toBuffer("image/png");
}

async function main() {
    const startTime = Date.now();
    console.log("Starting paint-by-numbers generation...");

    const args = minimist(process.argv.slice(2));
    const imagePath = args.i;
    const svgPath = args.o;

    if (typeof imagePath === "undefined" || typeof svgPath === "undefined") {
        console.log("Usage: exe -i <input_image> -o <output_svg> [-c <settings_json>]");
        process.exit(1);
    }

    let configPath = args.c;
    if (typeof configPath === "undefined") {
        configPath = path.join(process.cwd(), "settings.json");
    } else {
        if (!path.isAbsolute(configPath)) {
            configPath = path.join(process.cwd(), configPath);
        }
    }

    const settings: CLISettings = require(configPath);

    const img = await canvas.loadImage(imagePath);
    const c = canvas.createCanvas(img.width, img.height);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    let imgData = ctx.getImageData(0, 0, c.width, c.height) as unknown as ImageData;

    // resize if required
    if (settings.resizeImageIfTooLarge && (c.width > settings.resizeImageWidth || c.height > settings.resizeImageHeight)) {
        let width = c.width;
        let height = c.height;
        if (width > settings.resizeImageWidth) {
            const newWidth = settings.resizeImageWidth;
            const newHeight = c.height / c.width * settings.resizeImageWidth;
            width = newWidth;
            height = newHeight;
        }
        if (height > settings.resizeImageHeight) {
            const newHeight = settings.resizeImageHeight;
            const newWidth = width / height * newHeight;
            width = newWidth;
            height = newHeight;
        }

        const tempCanvas = canvas.createCanvas(width, height);
        tempCanvas.width = width;
        tempCanvas.height = height;
        tempCanvas.getContext("2d")!.drawImage(c, 0, 0, width, height);
        c.width = width;
        c.height = height;
        ctx.drawImage(tempCanvas, 0, 0, width, height);
        imgData = ctx.getImageData(0, 0, c.width, c.height) as unknown as ImageData;

        console.log(`Resized image to ${width}x${height}`);
    }

    console.log("Running k-means clustering");
    const kmeansStartTime = Date.now();
    const cKmeans = canvas.createCanvas(imgData.width, imgData.height);
    const ctxKmeans = cKmeans.getContext("2d")!;
    ctxKmeans.fillStyle = "white";
    ctxKmeans.fillRect(0, 0, cKmeans.width, cKmeans.height);

    const kmeansImgData = ctxKmeans.getImageData(0, 0, cKmeans.width, cKmeans.height) as unknown as ImageData;
    const ctx2d = ctx as unknown as CanvasRenderingContext2D;
    await ColorReducer.applyKMeansClustering(imgData, kmeansImgData, ctx2d, settings, (kmeans) => {
        const progress = (100 - (kmeans.currentDeltaDistanceDifference > 100 ? 100 : kmeans.currentDeltaDistanceDifference)) / 100;
        ctxKmeans.putImageData(kmeansImgData, 0, 0);
    });
    const kmeansEndTime = Date.now();
    console.log(`K-means clustering completed in ${kmeansEndTime - kmeansStartTime}ms`);

    const colormapResult = ColorReducer.createColorMap(kmeansImgData);

    let facetResult = new FacetResult();
    if (typeof settings.narrowPixelStripCleanupRuns === "undefined" || settings.narrowPixelStripCleanupRuns === 0) {
        console.log("Creating facets");
        const facetsStartTime = Date.now();
        facetResult = await FacetCreator.getFacets(imgData.width, imgData.height, colormapResult.imgColorIndices, (progress) => {
            // progress
        });
        const facetsEndTime = Date.now();
        console.log(`Facet creation completed in ${facetsEndTime - facetsStartTime}ms`);

        console.log("Reducing facets");
        const reduceStartTime = Date.now();
        await FacetReducer.reduceFacets(settings.removeFacetsSmallerThanNrOfPoints, settings.removeFacetsFromLargeToSmall, settings.maximumNumberOfFacets, colormapResult.colorsByIndex, facetResult, colormapResult.imgColorIndices, (progress) => {
            // progress
        });
        const reduceEndTime = Date.now();
        console.log(`Facet reduction completed in ${reduceEndTime - reduceStartTime}ms`);
    } else {
        for (let run = 0; run < settings.narrowPixelStripCleanupRuns; run++) {
            console.log("Removing narrow pixels run #" + (run + 1));
            const narrowPixelStartTime = Date.now();
            // clean up narrow pixel strips
            await ColorReducer.processNarrowPixelStripCleanup(colormapResult);
            const narrowPixelEndTime = Date.now();
            console.log(`Narrow pixel cleanup run #${run + 1} completed in ${narrowPixelEndTime - narrowPixelStartTime}ms`);

            console.log("Creating facets");
            const facetsStartTime = Date.now();
            facetResult = await FacetCreator.getFacets(imgData.width, imgData.height, colormapResult.imgColorIndices, (progress) => {
                // progress
            });
            const facetsEndTime = Date.now();
            console.log(`Facet creation completed in ${facetsEndTime - facetsStartTime}ms`);

            console.log("Reducing facets");
            const reduceStartTime = Date.now();
            await FacetReducer.reduceFacets(settings.removeFacetsSmallerThanNrOfPoints, settings.removeFacetsFromLargeToSmall, settings.maximumNumberOfFacets, colormapResult.colorsByIndex, facetResult, colormapResult.imgColorIndices, (progress) => {
                // progress
            });
            const reduceEndTime = Date.now();
            console.log(`Facet reduction completed in ${reduceEndTime - reduceStartTime}ms`);

            // the colormapResult.imgColorIndices get updated as the facets are reduced, so just do a few runs of pixel cleanup
        }
    }

    console.log("Build border paths");
    const borderPathsStartTime = Date.now();
    await FacetBorderTracer.buildFacetBorderPaths(facetResult, (progress) => {
        // progress
    });
    const borderPathsEndTime = Date.now();
    console.log(`Border path building completed in ${borderPathsEndTime - borderPathsStartTime}ms`);

    console.log("Build border path segments");
    const borderSegmentsStartTime = Date.now();
    await FacetBorderSegmenter.buildFacetBorderSegments(facetResult, settings.nrOfTimesToHalveBorderSegments, (progress) => {
        // progress
    });
    const borderSegmentsEndTime = Date.now();
    console.log(`Border segment building completed in ${borderSegmentsEndTime - borderSegmentsStartTime}ms`);

    console.log("Determine label placement");
    const labelPlacementStartTime = Date.now();
    await FacetLabelPlacer.buildFacetLabelBounds(facetResult, (progress) => {
        // progress
    });
    const labelPlacementEndTime = Date.now();
    console.log(`Label placement completed in ${labelPlacementEndTime - labelPlacementStartTime}ms`);

    for (const profile of settings.outputProfiles) {
        console.log("Generating output for " + profile.name);
        const outputStartTime = Date.now();

        if (typeof profile.filetype === "undefined") {
            profile.filetype = "svg";
        }

        const svgBasePath = path.join(path.dirname(svgPath), path.basename(svgPath).substr(0, path.basename(svgPath).length - path.extname(svgPath).length) + "-" + profile.name);
        const writeProfileOutput = async (outputBasePath: string, svgString: string) => {
            const fullPath = `${outputBasePath}.${profile.filetype}`;
            if (profile.filetype === "svg") {
                fs.writeFileSync(fullPath, svgString);
            } else if (profile.filetype === "png") {
                const imageBuffer = await rasterizeSvg(svgString, "png");
                fs.writeFileSync(fullPath, imageBuffer);
            } else if (profile.filetype === "jpg") {
                const imageBuffer = await rasterizeSvg(svgString, "jpg", profile.filetypeQuality);
                fs.writeFileSync(fullPath, imageBuffer);
            }
        };

        if (profile.svgColorHighlight) {
            const highlightIndices = new Set<number>();
            for (const facet of facetResult.facets) {
                if (facet !== null) {
                    highlightIndices.add(facet.color);
                }
            }

            const sortedHighlightIndices = Array.from(highlightIndices).sort((a, b) => a - b);
            for (const colorIndex of sortedHighlightIndices) {
                const highlightSvgString = await createSVG(
                    facetResult,
                    colormapResult.colorsByIndex,
                    profile.svgSizeMultiplier,
                    profile.svgFillFacets,
                    profile.svgShowBorders,
                    profile.svgShowLabels,
                    profile.svgFontSize,
                    profile.svgFontColor,
                    null,
                    colorIndex
                );
                await writeProfileOutput(`${svgBasePath}-highlight-${colorIndex}`, highlightSvgString);
            }
        } else {
            const svgString = await createSVG(
                facetResult,
                colormapResult.colorsByIndex,
                profile.svgSizeMultiplier,
                profile.svgFillFacets,
                profile.svgShowBorders,
                profile.svgShowLabels,
                profile.svgFontSize,
                profile.svgFontColor
            );
            await writeProfileOutput(svgBasePath, svgString);
        }

        const outputEndTime = Date.now();
        console.log(`Output generation for ${profile.name} completed in ${outputEndTime - outputStartTime}ms`);
    }

    console.log("Generating palette info");
    const paletteStartTime = Date.now();
    const palettePath = path.join(path.dirname(svgPath), path.basename(svgPath).substr(0, path.basename(svgPath).length - path.extname(svgPath).length) + ".json");

    const colorFrequency: number[] = [];
    for (const color of colormapResult.colorsByIndex) {
        colorFrequency.push(0);
    }

    for (const facet of facetResult.facets) {
        if (facet !== null) {
            colorFrequency[facet.color] += facet.pointCount;
        }
    }

    const colorAliasesByColor: { [key: string]: string } = {};
    for (const alias of Object.keys(settings.colorAliases)) {
        colorAliasesByColor[settings.colorAliases[alias].join(",")] = alias;
    }

    const totalFrequency = colorFrequency.reduce((sum, val) => sum + val);

    const paletteInfo = JSON.stringify(colormapResult.colorsByIndex.map((color, index) => {
        return {
            areaPercentage: colorFrequency[index] / totalFrequency,
            color,
            colorAlias: colorAliasesByColor[color.join(",")],
            frequency: colorFrequency[index],
            index,
        };
    }), null, 2);

    fs.writeFileSync(palettePath, paletteInfo);
    const paletteEndTime = Date.now();
    console.log(`Palette generation completed in ${paletteEndTime - paletteStartTime}ms`);

    const endTime = Date.now();
    const totalTime = endTime - startTime;
    console.log(`Total runtime: ${totalTime}ms (${(totalTime / 1000).toFixed(2)}s)`);
}

async function createSVG(
    facetResult: FacetResult,
    colorsByIndex: RGB[],
    sizeMultiplier: number,
    fill: boolean,
    stroke: boolean,
    addColorLabels: boolean,
    fontSize: number = 60,
    fontColor: string = "black",
    onUpdate: ((progress: number) => void) | null = null,
    highlightColorIndex: number | null = null
) {

    let svgString = "";
    const xmlns = "http://www.w3.org/2000/svg";

    const svgWidth = sizeMultiplier * facetResult.width;
    const svgHeight = sizeMultiplier * facetResult.height;
    svgString += `<?xml version="1.0" standalone="no"?>
                  <svg width="${svgWidth}" height="${svgHeight}" xmlns="${xmlns}">`;

    for (const f of facetResult.facets) {

        if (f != null && f.borderSegments.length > 0) {
            let newpath: Point[] = [];
            const useSegments = true;
            if (useSegments) {
                newpath = f.getFullPathFromBorderSegments(false);
            } else {
                for (let i: number = 0; i < f.borderPath.length; i++) {
                    newpath.push(new Point(f.borderPath[i].getWallX() + 0.5, f.borderPath[i].getWallY() + 0.5));
                }
            }
            if (newpath[0].x !== newpath[newpath.length - 1].x || newpath[0].y !== newpath[newpath.length - 1].y) {
                newpath.push(newpath[0]);
            } // close loop if necessary

            // Create a path in SVG's namespace
            // using quadratic curve absolute positions

            let svgPathString = "";

            let data = "M ";
            data += newpath[0].x * sizeMultiplier + " " + newpath[0].y * sizeMultiplier + " ";
            for (let i: number = 1; i < newpath.length; i++) {
                const midpointX = (newpath[i].x + newpath[i - 1].x) / 2;
                const midpointY = (newpath[i].y + newpath[i - 1].y) / 2;
                data += "Q " + (midpointX * sizeMultiplier) + " " + (midpointY * sizeMultiplier) + " " + (newpath[i].x * sizeMultiplier) + " " + (newpath[i].y * sizeMultiplier) + " ";
            }

            const pathData = data.trim();
            const isHighlightedFacet = highlightColorIndex !== null && f.color === highlightColorIndex;

            let svgStroke = "";
            if (stroke) {
                svgStroke = "#000";
            } else {
                // make the border the same color as the fill color if there is no border stroke
                // to not have gaps in between facets
                if (fill) {
                    svgStroke = `rgb(${colorsByIndex[f.color][0]},${colorsByIndex[f.color][1]},${colorsByIndex[f.color][2]})`;
                }
            }

            let svgFill = "";
            if (fill) {
                svgFill = `rgb(${colorsByIndex[f.color][0]},${colorsByIndex[f.color][1]},${colorsByIndex[f.color][2]})`;
            } else {
                svgFill = "none";
            }

            svgPathString = `<path data-facetId="${f.id}" d="${pathData}" `;

            svgPathString += `style="`;
            svgPathString += `fill: ${svgFill};`;
            if (svgStroke !== "") {
                svgPathString += `stroke: ${svgStroke}; stroke-width:1px`;
            }
            svgPathString += `"`;

            svgPathString += `>`;

            svgPathString += `</path>`;

            svgString += svgPathString;

            if (isHighlightedFacet) {
                const highlightStrokeWidth = Math.max(6, Math.ceil(sizeMultiplier * 3));
                svgString += `<path data-facetId="${f.id}-highlight" d="${pathData}" style="fill: none; stroke: #ffff00; stroke-width:${highlightStrokeWidth}px; stroke-linejoin:round; stroke-linecap:round;"></path>`;
            }

            // add the color labels if necessary. I mean, this is the whole idea behind the paint by numbers part
            // so I don't know why you would hide them
            if (addColorLabels) {

                const labelOffsetX = f.labelBounds.minX * sizeMultiplier;
                const labelOffsetY = f.labelBounds.minY * sizeMultiplier;
                const labelWidth = f.labelBounds.width * sizeMultiplier;
                const labelHeight = f.labelBounds.height * sizeMultiplier;

                //     const svgLabelString = `<g class="label" transform="translate(${labelOffsetX},${labelOffsetY})">
                //     <svg width="${labelWidth}" height="${labelHeight}" overflow="visible" viewBox="-50 -50 100 100" preserveAspectRatio="xMidYMid meet">
                //         <rect xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" fill="rgb(255,255,255,0.5)" x="-50" y="-50"/>
                //         <text font-family="Tahoma" font-size="60" dominant-baseline="middle" text-anchor="middle">${f.color}</text>
                //     </svg>
                //    </g>`;

                const nrOfDigits = (f.color + "").length;
                const svgLabelString = `<g class="label" transform="translate(${labelOffsetX},${labelOffsetY})">
                                        <svg width="${labelWidth}" height="${labelHeight}" overflow="visible" viewBox="-50 -50 100 100" preserveAspectRatio="xMidYMid meet">
                                            <text font-family="Verdana" font-weight="bold" font-size="${(fontSize / nrOfDigits)}" dominant-baseline="middle" text-anchor="middle" fill="${fontColor}">${f.color}</text>
                                        </svg>
                                       </g>`;

                svgString += svgLabelString;
            }
        }
    }

    svgString += `</svg>`;

    return svgString;
}

main().then(() => {
    console.log("Finished");
}).catch((err) => {
    console.error("Error: " + err.name + " " + err.message + " " + err.stack);
});

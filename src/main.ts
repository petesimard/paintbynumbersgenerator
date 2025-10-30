import { downloadHighlights, downloadPalettePng, downloadPNG, downloadSVG, loadExample, process, updateOutput, applyOutputOptionsToUI, applySettingsToUI, loadImageFromUrl, setCurrentGenerationId, log, restoreSavedGeneration } from "./gui";
import { Clipboard } from "./lib/clipboard";
import { fetchGeneration } from "./api";

$(document).ready(async function () {

    $(".tabs").tabs();
    $(".tooltipped").tooltip();

    const clip = new Clipboard("canvas", true);
    document.addEventListener("paste", () => {
        setCurrentGenerationId(null);
    });

    $("#file").change(function (ev) {
        const files = (<HTMLInputElement>$("#file").get(0)).files;
        if (files !== null && files.length > 0) {
            const reader = new FileReader();
            reader.onloadend = function () {
                const img = document.createElement("img");
                img.onload = () => {
                    const c = document.getElementById("canvas") as HTMLCanvasElement;
                    const ctx = c.getContext("2d")!;
                    c.width = img.naturalWidth;
                    c.height = img.naturalHeight;
                    ctx.drawImage(img, 0, 0);
                    setCurrentGenerationId(null);
                };
                img.onerror = () => {
                    alert("Unable to load image");
                }
                img.src = <string>reader.result;
            }
            reader.readAsDataURL(files[0]);
        }
    });

    $("#btnProcess").click(async function () {
        try {
            await process(true);
        } catch (err) {
            alert("Error: " + err);
        }
    });

    $("#chkShowLabels, #chkFillFacets, #chkShowBorders, #chkHighlightColor, #txtSizeMultiplier, #txtLabelFontSize, #txtLabelFontColor, #txtHighlightColorIndex").change(async () => {
        await updateOutput();
    });

    $("#btnDownloadSVG").click(function () {
        downloadSVG();
    });

    $("#btnDownloadPNG").click(function () {
        downloadPNG();
    });

    $("#btnDownloadPalettePNG").click(function () {
        downloadPalettePng();
    });

    $("#btnDownloadHighlights").click(async function () {
        await downloadHighlights();
    });

    $("#palette").on("click", ".color", async function () {
        const colorIndex = parseInt($(this).attr("data-color-index") + "");
        if (!isNaN(colorIndex)) {
            $("#chkHighlightColor").prop("checked", true);
            $("#txtHighlightColorIndex").val(colorIndex);
            if (typeof M !== "undefined" && M.updateTextFields) {
                M.updateTextFields();
            }
            await updateOutput();
        }
    });

    $("#lnkTrivial").click(() => { setCurrentGenerationId(null); loadExample("imgTrivial"); return false; });
    $("#lnkSmall").click(() => { setCurrentGenerationId(null); loadExample("imgSmall"); return false; });
    $("#lnkMedium").click(() => { setCurrentGenerationId(null); loadExample("imgMedium"); return false; });

    if (typeof M !== "undefined" && M.updateTextFields) {
        M.updateTextFields();
    }

    const searchParams = new URLSearchParams(window.location.search);
    const generationId = searchParams.get("id");
    if (generationId) {
        try {
            const record = await fetchGeneration(generationId);
            setCurrentGenerationId(record.id);
            applySettingsToUI(record.settings);
            applyOutputOptionsToUI(record.outputOptions);
            await loadImageFromUrl(record.inputImagePath);
            await restoreSavedGeneration(record);
            log("Restored generation " + record.id);
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            log("Unable to restore generation: " + message);
            console.error(err);
            loadExample("imgSmall");
        }
    } else {
        loadExample("imgSmall");
    }
});
